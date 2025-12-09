terraform {
  required_providers {
    kubernetes = {
      source = "hashicorp/kubernetes"
      version = "2.23.0"
    }
  }
}

provider "kubernetes" {
  config_path = "~/.kube/config"
}

resource "kubernetes_config_map" "agent_demo" {
  metadata {
    name = "agent-hello-world"
  }

  data = {
    "deployed_by" = "ai-agent"
    "message"     = "Infrastructure managed by Least Privilege Gateway"
  }
}