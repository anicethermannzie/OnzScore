locals {
  labels = {
    project = "onzscore"
    env     = "prod"
    managed = "terraform"
  }
  ssh_public_key = trimspace(file(pathexpand(var.ssh_public_key_path)))
}

resource "hcloud_ssh_key" "admin" {
  name       = "onzscore-admin"
  public_key = local.ssh_public_key
  labels     = local.labels
}

# Pare-feu réseau Hetzner (avant même d'atteindre la machine).
# Le web passe par le tunnel Cloudflare (connexion SORTANTE) : aucun port 80/443 n'est ouvert
# par défaut, l'IP du serveur ne sert à rien à un attaquant web.
# SSH : clé uniquement + fail2ban. Ouvert aux IP du CD (GitHub Actions n'a pas d'IP fixe) ;
# la clé du CD est bridée par une commande forcée (ops/deploy/ci-ssh-gate.sh).
resource "hcloud_firewall" "web" {
  name   = "onzscore-web"
  labels = local.labels

  rule {
    description = "SSH (admin + CD)"
    direction   = "in"
    protocol    = "tcp"
    port        = "22"
    source_ips  = distinct(concat(var.admin_ip_cidrs, var.ci_ssh_cidrs))
  }

  dynamic "rule" {
    for_each = var.expose_http ? ["80", "443"] : []
    content {
      description = "HTTP/HTTPS direct (désactivé quand le tunnel Cloudflare est utilisé)"
      direction   = "in"
      protocol    = "tcp"
      port        = rule.value
      source_ips  = ["0.0.0.0/0", "::/0"]
    }
  }

  rule {
    description = "ICMP (ping)"
    direction   = "in"
    protocol    = "icmp"
    source_ips  = ["0.0.0.0/0", "::/0"]
  }
}

resource "hcloud_server" "app" {
  name         = var.server_name
  server_type  = var.server_type
  image        = var.image
  location     = var.location
  ssh_keys     = [hcloud_ssh_key.admin.id]
  firewall_ids = [hcloud_firewall.web.id]
  backups      = false # nos sauvegardes Postgres partent vers R2 (ops/backup)
  labels       = local.labels

  user_data = templatefile("${path.module}/cloud-init.yaml.tftpl", {
    deploy_user       = var.deploy_user
    ssh_public_key    = local.ssh_public_key
    ci_ssh_public_key = trimspace(file(pathexpand(var.ci_ssh_public_key_path)))
  })

  public_net {
    ipv4_enabled = true
    ipv6_enabled = true
  }

  lifecycle {
    # Modifier cloud-init après création ne doit pas détruire le serveur.
    ignore_changes = [user_data, ssh_keys, image]
  }
}
