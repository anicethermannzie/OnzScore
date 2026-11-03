variable "hcloud_token" {
  description = "Token API Hetzner Cloud (Console > Projet > Security > API tokens, Read & Write)"
  type        = string
  sensitive   = true
}

variable "ssh_public_key_path" {
  description = "Chemin de ta clé publique SSH (ed25519 recommandée)"
  type        = string
  default     = "~/.ssh/id_ed25519.pub"
}

variable "ci_ssh_public_key_path" {
  description = "Clé publique DÉDIÉE au CD GitHub Actions (ssh-keygen -t ed25519 -f ~/.ssh/onzscore_ci -C ci@onzscore)"
  type        = string
  default     = "~/.ssh/onzscore_ci.pub"
}

variable "ci_ssh_cidrs" {
  description = "Origines autorisées en SSH pour le CD. GitHub Actions n'a pas d'IP fixe : ouvert par défaut, protégé par clé + commande forcée + fail2ban."
  type        = list(string)
  default     = ["0.0.0.0/0", "::/0"]
}

variable "expose_http" {
  description = "Ouvrir 80/443 directement. false quand le trafic passe par le tunnel Cloudflare (recommandé)."
  type        = bool
  default     = false
}

variable "admin_ip_cidrs" {
  description = "IP(s) autorisées en SSH, ex: [\"203.0.113.10/32\"]. Jamais 0.0.0.0/0."
  type        = list(string)

  validation {
    condition     = !contains(var.admin_ip_cidrs, "0.0.0.0/0")
    error_message = "SSH ouvert au monde entier interdit : mets ton IP en /32."
  }
}

variable "server_name" {
  type    = string
  default = "onzscore-prod-1"
}

variable "server_type" {
  description = "cax21 = 4 vCPU / 8 Go ARM64 (Ampere). Les images du CD sont construites pour linux/arm64 : un type x86 (cx*, cpx*) ne les fait pas démarrer. Vérifie dispo et prix dans la console avant apply."
  type        = string
  default     = "cax21"
}

variable "location" {
  description = "fsn1/nbg1/hel1 (UE). Les serveurs ARM (cax*) ne sont proposés qu'en Europe : vérifie la disponibilité dans la console avant d'envisager ash/hil (USA)."
  type        = string
  default     = "nbg1"
}

variable "image" {
  type    = string
  default = "ubuntu-24.04"
}

variable "deploy_user" {
  type    = string
  default = "deploy"
}
