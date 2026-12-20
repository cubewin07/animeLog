"""Cloudinary clip helpers: signed direct uploads, delivery URLs, and cleanup."""

import time

import cloudinary.uploader
import cloudinary.utils
from django.conf import settings

CLIP_FOLDER = "anime_log/clips"
CLIP_PREFIX = f"{CLIP_FOLDER}/"


def _cloudinary_config():
    cfg = getattr(settings, "CLOUDINARY_STORAGE", None) or {}
    return {
        "cloud_name": cfg.get("CLOUD_NAME") or "",
        "api_key": cfg.get("API_KEY") or "",
        "api_secret": cfg.get("API_SECRET") or "",
    }


def is_valid_clip_public_id(public_id: str) -> bool:
    if not public_id:
        return True
    if not public_id.startswith(CLIP_PREFIX):
        return False
    tail = public_id[len(CLIP_PREFIX) :]
    if not tail or ".." in public_id or public_id.endswith("/"):
        return False
    return True


def clip_url(public_id: str | None) -> str | None:
    if not public_id:
        return None
    cloud_name = _cloudinary_config()["cloud_name"]
    if not cloud_name:
        return None
    return f"https://res.cloudinary.com/{cloud_name}/video/upload/{public_id}.webm"


def sign_clip_upload() -> dict:
    """Return short-lived signed parameters for a direct video upload to Cloudinary.

    The API secret never leaves Django.
    """
    cfg = _cloudinary_config()
    if not (cfg["cloud_name"] and cfg["api_key"] and cfg["api_secret"]):
        raise RuntimeError("Cloudinary credentials are not configured.")
    timestamp = int(time.time())
    params_to_sign = {
        "folder": CLIP_FOLDER,
        "timestamp": timestamp,
    }
    signature = cloudinary.utils.api_sign_request(params_to_sign, cfg["api_secret"])
    return {
        "cloud_name": cfg["cloud_name"],
        "api_key": cfg["api_key"],
        "timestamp": timestamp,
        "folder": CLIP_FOLDER,
        "signature": signature,
        "resource_type": "video",
        "upload_url": f"https://api.cloudinary.com/v1_1/{cfg['cloud_name']}/video/upload",
    }


def destroy_clip(public_id: str | None) -> bool:
    """Delete a clip video from Cloudinary. Returns True when a destroy call was issued."""
    if not public_id or not is_valid_clip_public_id(public_id):
        return False
    cfg = _cloudinary_config()
    if not (cfg["cloud_name"] and cfg["api_key"] and cfg["api_secret"]):
        return False
    cloudinary.uploader.destroy(
        public_id,
        resource_type="video",
        invalidate=True,
        cloud_name=cfg["cloud_name"],
        api_key=cfg["api_key"],
        api_secret=cfg["api_secret"],
    )
    return True
