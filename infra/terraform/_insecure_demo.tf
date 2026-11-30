# INSECURE DEMO — DO NOT MERGE, DO NOT APPLY.
# This file exists ONLY on the `vulnerable-demo` branch so Checkov (IaC scan)
# has real misconfigurations to catch. Every resource here is deliberately wrong.

# An S3 bucket with no encryption, no versioning, no public-access block, and
# no logging — Checkov should raise several findings on this one resource.
resource "aws_s3_bucket" "insecure_demo" {
  bucket = "breachatlas-insecure-demo-bucket"
}

# A security group open to the entire internet on every port.
resource "aws_security_group" "insecure_demo" {
  name        = "insecure-demo"
  description = "Deliberately wide open for the scanner demo"
  vpc_id      = "vpc-00000000"

  ingress {
    description = "WIDE OPEN — all TCP ports from anywhere"
    from_port   = 0
    to_port     = 65535
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }

  egress {
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }
}
