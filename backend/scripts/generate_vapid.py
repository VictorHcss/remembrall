"""Gera o par de chaves VAPID usado nas notificações push.

Uso, a partir da pasta backend:  python -m scripts.generate_vapid

Cole as duas linhas impressas nas variáveis de ambiente da API (no Render: lembrol-api ->
Environment; localmente: .env.local). A chave privada é um segredo: não a coloque no git.
Trocar as chaves invalida as assinaturas existentes (cada aparelho precisa ativar de novo).
"""

import base64

from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import ec


def b64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def generate() -> tuple[str, str]:
    key = ec.generate_private_key(ec.SECP256R1())
    private = key.private_numbers().private_value.to_bytes(32, "big")
    public = key.public_key().public_bytes(serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint)
    return b64url(public), b64url(private)


if __name__ == "__main__":
    public, private = generate()
    print(f"VAPID_PUBLIC_KEY={public}")
    print(f"VAPID_PRIVATE_KEY={private}")
