// Resize/composite the exact user-selected artwork; never redraw its geometry.
const fs = require('node:fs/promises');
const path = require('node:path');
const sharp = require('sharp');
const root = path.resolve(__dirname, '../public');
const brand = path.join(root, 'brand');
const source = path.join(brand, 'eleven-source.jpg');
const background = '#0c0c0c';

async function main() {
  // Frame the supplied sphere, preserving the white 11 and all three data points.
  const square = await sharp(source).extract({ left: 102, top: 92, width: 1050, height: 1050 }).resize(1024).png().toBuffer();
  const canvas = (size, fill = { r: 0, g: 0, b: 0, alpha: 0 }) => sharp({ create: { width: size, height: size, channels: 4, background: fill } });
  await fs.writeFile(path.join(brand, 'eleven-mark.png'), square);
  for (const name of ['eleven-ball-256.png', 'onzscore-mark.png', 'onzscore-mark-dark.png']) await sharp(square).resize(256).png().toFile(path.join(brand, name));

  // Keep the established OnzScore lettering; replace the entire old symbol.
  const lettering = await fs.readFile(path.join(brand, 'eleven-lettering.png'));
  const logotype = await sharp({ create: { width: 288, height: 64, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite([{ input: await sharp(square).resize(64).toBuffer(), left: 0, top: 0 }, { input: lettering, left: 76, top: 12 }]).png().toBuffer();
  for (const name of ['eleven-wordmark.png', 'onzscore-wordmark-dark.png', 'onzscore-logo-dark.png', 'onzscore-logo.png']) await fs.writeFile(path.join(brand, name), logotype);

  const icon = async (size, ratio, filename) => {
    const side = Math.round(size * ratio);
    const resized = await sharp(square).resize(side).toBuffer();
    await canvas(size, background).composite([{ input: resized, left: Math.round((size - side) / 2), top: Math.round((size - side) / 2) }]).png().toFile(path.join(root, filename));
  };
  await icon(192, 1, 'icons/icon-192.png');
  await icon(512, 1, 'icons/icon-512.png');
  await icon(512, 0.94, 'icons/maskable-512.png');
  await icon(180, 1, 'icons/apple-touch-icon.png');
  await icon(64, 1, 'brand/favicon.png');
  const favicon = await fs.readFile(path.join(brand, 'favicon.png'));
  // SVG compatibility entry embeds the same generated asset, no second mark.
  await fs.writeFile(path.join(brand, 'favicon.svg'), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><image width="64" height="64" href="data:image/png;base64,${favicon.toString('base64')}"/></svg>\n`);
  console.log('Generated consistent header, splash, install, maskable and favicon assets.');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
