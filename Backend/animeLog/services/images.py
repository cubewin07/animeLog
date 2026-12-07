"""
Image URLs for the new screens.

Cloudinary resizes on the fly when a transformation is put in the URL, so a
thumbnail is the same image with `c_limit,w_<width>,f_auto,q_auto` inserted
after `/upload/`. Local files have no resizer and fall back to the full URL.
"""

UPLOAD_MARKER = "/image/upload/"


def image_url(image):
    if image is None or not image.file:
        return None
    try:
        return image.file.url
    except ValueError:
        return None


def thumb_url(image, width=480):
    url = image_url(image)
    if not url or UPLOAD_MARKER not in url:
        return url
    head, tail = url.split(UPLOAD_MARKER, 1)
    return f"{head}{UPLOAD_MARKER}c_limit,w_{int(width)},f_auto,q_auto/{tail}"


def image_ref(image, width=480):
    """The small image shape every new endpoint returns."""
    if image is None:
        return None
    return {
        "id": image.pk,
        "url": image_url(image),
        "thumb_url": thumb_url(image, width),
        "title": image.title,
        "alt_text": image.alt_text or "",
    }
