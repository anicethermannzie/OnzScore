terraform {
  required_version = ">= 1.6"

  required_providers {
    hcloud = {
      source  = "hetznercloud/hcloud"
      version = "~> 1.49"
    }
  }

  # Étape suivante : état distant (Cloudflare R2 ou S3). En local pour l'instant.
  # backend "s3" { ... }
}

provider "hcloud" {
  token = var.hcloud_token
}
