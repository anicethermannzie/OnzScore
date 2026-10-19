output "server_ipv4" {
  value = hcloud_server.app.ipv4_address
}

output "server_ipv6" {
  value = hcloud_server.app.ipv6_address
}

output "ssh_command" {
  value = "ssh ${var.deploy_user}@${hcloud_server.app.ipv4_address}"
}
