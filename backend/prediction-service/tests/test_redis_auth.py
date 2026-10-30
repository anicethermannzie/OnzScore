"""Redis password authentication for prediction-service (test-only values, no real credential)."""

import logging
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch

from redis.exceptions import AuthenticationError, ConnectionError as RedisConnectionError, ResponseError

from src.config import redis_client
from src.config.redis_client import (
    AUTH_FAILURE_MESSAGE,
    InMemoryRedisMock,
    init_redis,
    is_auth_failure,
    note_redis_failure,
    resolve_redis_password,
)

NASTY = "Sp3c!@#%^&*()_+-=[]{}|;:'\",.<>/?~`$x \\ ünï €"


def cfg(**overrides):
    base = dict(redis_password="", redis_password_file="", is_production=False)
    base.update(overrides)
    return SimpleNamespace(**base)


class ResolvePasswordTests(unittest.TestCase):
    def secret_file(self, content) -> str:
        """Write the exact bytes (str is UTF-8 encoded) so no newline translation can hide a difference."""
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        path = Path(directory.name) / "redis_password"
        path.write_bytes(content if isinstance(content, bytes) else content.encode("utf-8"))
        return str(path)

    def test_nothing_configured_is_empty_outside_production(self):
        self.assertEqual(resolve_redis_password(cfg()), "")

    def test_environment_password_is_returned_verbatim(self):
        self.assertEqual(resolve_redis_password(cfg(redis_password=NASTY)), NASTY)

    def test_exactly_one_trailing_line_feed_is_removed_from_a_file_and_from_the_environment(self):
        for content in (NASTY, NASTY + "\n"):
            with self.subTest(content=repr(content[-2:])):
                self.assertEqual(resolve_redis_password(cfg(redis_password_file=self.secret_file(content))), NASTY)
        self.assertEqual(resolve_redis_password(cfg(redis_password=NASTY + "\n")), NASTY)

    def test_internal_and_leading_line_breaks_and_surrounding_spaces_are_kept(self):
        for content in ("a\nb", "\nabc", " abc "):
            with self.subTest(content=repr(content)):
                self.assertEqual(resolve_redis_password(cfg(redis_password_file=self.secret_file(content))), content)

    def test_empty_newline_only_multi_newline_crlf_and_lone_cr_are_all_rejected(self):
        for content in ("", "\n", "\n\n\n", "abc\r\n", "\r\n", "abc\n\n", "abc\r", "abc\r\n\r\n"):
            with self.subTest(content=repr(content)):
                with self.assertRaisesRegex(RuntimeError, r"REDIS_PASSWORD_FILE (is empty|must not end with a line break)"):
                    resolve_redis_password(cfg(redis_password_file=self.secret_file(content)))
        for value in ("\n", "\n\n", "abc\n\n", "abc\r\n", "abc\r"):
            with self.subTest(env=repr(value)):
                with self.assertRaisesRegex(RuntimeError, r"REDIS_PASSWORD (is empty|must not end with a line break)"):
                    resolve_redis_password(cfg(redis_password=value))

    def test_crlf_is_not_translated_away_before_the_rule_is_applied(self):
        # Text mode would turn CRLF into LF and accept it; the Redis server sees the raw bytes and refuses.
        with self.assertRaisesRegex(RuntimeError, "must not end with a line break"):
            resolve_redis_password(cfg(redis_password_file=self.secret_file(b"abc\r\n")))

    def test_invalid_utf8_is_an_error_not_a_silent_replacement(self):
        with self.assertRaisesRegex(RuntimeError, "not valid UTF-8"):
            resolve_redis_password(cfg(redis_password_file=self.secret_file(b"a\xff\xfe")))

    def test_file_wins_over_environment_password(self):
        path = self.secret_file("from-file")
        self.assertEqual(resolve_redis_password(cfg(redis_password_file=path, redis_password="from-env")), "from-file")

    def test_unreadable_file_is_an_error_that_does_not_leak(self):
        with self.assertRaisesRegex(RuntimeError, r"cannot be read \(FileNotFoundError\)"):
            resolve_redis_password(cfg(redis_password_file="/nonexistent/redis_password"))

    def test_production_requires_a_password(self):
        with self.assertRaisesRegex(RuntimeError, "required in production"):
            resolve_redis_password(cfg(is_production=True))
        self.assertEqual(resolve_redis_password(cfg(is_production=True, redis_password="x")), "x")


class AuthFailureDetectionTests(unittest.TestCase):
    def test_recognises_missing_wrong_and_insufficient_credentials(self):
        for exc in (
            AuthenticationError("invalid username-password pair or user is disabled."),
            ResponseError("NOAUTH Authentication required."),
            ResponseError("WRONGPASS invalid username-password pair or user is disabled."),
            ResponseError("NOPERM this user has no permissions to run the command"),
        ):
            with self.subTest(exc=str(exc)[:20]):
                self.assertTrue(is_auth_failure(exc))

    def test_does_not_misclassify_ordinary_failures(self):
        for exc in (RedisConnectionError("Error 111 connecting to redis:6379. Connection refused."), TimeoutError("timed out"), ValueError("x")):
            self.assertFalse(is_auth_failure(exc))


class InitRedisTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        redis_client._redis_client = None
        self.addCleanup(setattr, redis_client, "_redis_client", None)
        self.client = MagicMock()
        self.client.ping = AsyncMock(return_value=True)
        self.client.aclose = AsyncMock()
        self.factory = MagicMock(return_value=self.client)
        patches = [
            patch.object(redis_client.aioredis, "Redis", self.factory),
            patch.object(redis_client.settings, "redis_host", "redis"),
            patch.object(redis_client.settings, "redis_port", 6379),
            patch.object(redis_client.settings, "redis_password", NASTY),
            patch.object(redis_client.settings, "redis_password_file", ""),
            patch.object(redis_client.settings, "environment", "development"),
        ]
        for item in patches:
            item.start()
            self.addCleanup(item.stop)

    async def test_password_is_a_separate_argument_never_embedded_in_a_url(self):
        result = await init_redis()
        self.assertIs(result, self.client)
        kwargs = self.factory.call_args.kwargs
        self.assertEqual(kwargs["password"], NASTY)
        self.assertEqual((kwargs["host"], kwargs["port"]), ("redis", 6379))
        self.assertNotIn("url", kwargs)
        self.assertFalse(self.factory.call_args.args)  # nothing positional, so no URL string

    async def test_no_password_means_none_not_an_empty_string(self):
        with patch.object(redis_client.settings, "redis_password", ""):
            await init_redis()
        self.assertIsNone(self.factory.call_args.kwargs["password"])

    async def test_a_rejected_credential_stops_startup_instead_of_falling_back(self):
        for failure in (AuthenticationError("invalid username-password pair"), ResponseError("NOAUTH Authentication required.")):
            with self.subTest(failure=str(failure)[:12]):
                redis_client._redis_client = None
                self.client.ping = AsyncMock(side_effect=failure)
                with self.assertLogs(redis_client.logger, level="ERROR") as logs, self.assertRaises(RuntimeError) as raised:
                    await init_redis()
                self.assertEqual(str(raised.exception), AUTH_FAILURE_MESSAGE)
                self.assertNotIsInstance(redis_client._redis_client, InMemoryRedisMock)
                self.assertNotIn(NASTY, "\n".join(logs.output) + str(raised.exception))
                self.client.aclose.assert_awaited()

    async def test_a_plain_outage_still_falls_back_to_memory_and_says_so(self):
        self.client.ping = AsyncMock(side_effect=RedisConnectionError("Error 111 connecting to redis:6379. Connection refused."))
        with self.assertLogs(redis_client.logger, level="ERROR") as logs:
            result = await init_redis()
        self.assertIsInstance(result, InMemoryRedisMock)
        self.assertIn("falling back to the in-memory cache", "\n".join(logs.output))
        self.assertNotIn(NASTY, "\n".join(logs.output))

    async def test_a_missing_production_password_fails_before_any_connection(self):
        with patch.object(redis_client.settings, "redis_password", ""), patch.object(redis_client.settings, "environment", "production"):
            with self.assertRaisesRegex(RuntimeError, "required in production"):
                await init_redis()
        self.client.ping.assert_not_awaited()


class SwallowedCacheErrorTests(unittest.TestCase):
    def setUp(self):
        redis_client._last_auth_log = None

    def test_auth_failures_during_cache_reads_are_logged_but_throttled(self):
        with self.assertLogs(redis_client.logger, level="ERROR") as logs:
            for _ in range(5):
                note_redis_failure(ResponseError("WRONGPASS invalid username-password pair"), "prediction cache read")
        self.assertEqual(len(logs.output), 1)
        self.assertIn(AUTH_FAILURE_MESSAGE, logs.output[0])
        self.assertNotIn("WRONGPASS", logs.output[0])

    def test_first_auth_failure_is_logged_even_when_the_clock_is_young(self):
        # time.monotonic() counts from boot on Linux: a fresh machine can be under 60s.
        with patch("src.config.redis_client.time.monotonic", return_value=10.0):
            with self.assertLogs(redis_client.logger, level="ERROR") as logs:
                note_redis_failure(ResponseError("WRONGPASS invalid username-password pair"), "prediction cache read")
        self.assertEqual(len(logs.output), 1)

    def test_ordinary_failures_stay_quiet(self):
        with self.assertNoLogs(redis_client.logger, level=logging.WARNING):
            note_redis_failure(RedisConnectionError("refused"), "prediction cache read")


if __name__ == "__main__":
    unittest.main()
