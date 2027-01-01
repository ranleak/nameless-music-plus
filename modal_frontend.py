"""Optional Next.js frontend hosting on Modal.

Set MODAL_API_URL in the nameless-music-frontend secret, then run:
    modal deploy modal_frontend.py
"""

import os
import subprocess
import modal

app = modal.App("nameless-music-plus-frontend")
frontend_image = modal.Image.from_dockerfile("Dockerfile.frontend")


@app.function(
    image=frontend_image,
    secrets=[modal.Secret.from_name("nameless-music-frontend")],
    timeout=3600,
)
@modal.web_server(3000, startup_timeout=180)
def frontend():
    environment = dict(os.environ)
    environment.update({"PORT": "3000", "HOSTNAME": "0.0.0.0", "NODE_ENV": "production"})
    subprocess.Popen(["node", "server.js"], cwd="/app", env=environment)
