"""Assemble one PDF from ordered PNG pages.

argv[1] is a JSON manifest: {"images":[{"path":"..."}],"output":"...","dpi":150}

Each page is re-encoded as JPEG and written as a PDF image XObject, so the
writer never holds more than one decoded page and the result stays small. The
script refuses missing/empty inputs and prints a small JSON summary.
"""

import io
import json
import os
import sys

from PIL import Image


def jpeg_of(path, quality=88):
    image = Image.open(path)
    image.load()
    if image.mode not in ("RGB", "L"):
        image = image.convert("RGB")
    if image.mode == "L":
        image = image.convert("RGB")
    width, height = image.size
    buffer = io.BytesIO()
    image.save(buffer, "JPEG", quality=quality, optimize=True)
    image.close()
    return buffer.getvalue(), width, height


def write_pdf(items, output, dpi):
    count = len(items)
    page_ids = [3 + 3 * index for index in range(count)]
    kids = " ".join("%d 0 R" % page_id for page_id in page_ids)
    offsets = {}

    with open(output, "wb") as handle:
        def begin(object_id):
            offsets[object_id] = handle.tell()
            handle.write(("%d 0 obj\n" % object_id).encode("ascii"))

        def end():
            handle.write(b"\nendobj\n")

        handle.write(b"%PDF-1.4\n%\xe2\xe3\xcf\xd3\n")

        begin(1)
        handle.write(b"<< /Type /Catalog /Pages 2 0 R >>")
        end()

        begin(2)
        handle.write(("<< /Type /Pages /Kids [%s] /Count %d >>" % (kids, count)).encode("ascii"))
        end()

        for index, item in enumerate(items):
            jpeg, width, height = jpeg_of(item["path"])
            page_id = 3 + 3 * index
            content_id = page_id + 1
            image_id = page_id + 2
            page_width = width * 72.0 / dpi
            page_height = height * 72.0 / dpi

            begin(page_id)
            handle.write((
                "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 %.3f %.3f] "
                "/Resources << /XObject << /Im0 %d 0 R >> >> /Contents %d 0 R >>"
                % (page_width, page_height, image_id, content_id)
            ).encode("ascii"))
            end()

            content = ("q %.3f 0 0 %.3f 0 0 cm /Im0 Do Q"
                       % (page_width, page_height)).encode("ascii")
            begin(content_id)
            handle.write(("<< /Length %d >>\nstream\n" % len(content)).encode("ascii"))
            handle.write(content)
            handle.write(b"\nendstream")
            end()

            begin(image_id)
            handle.write((
                "<< /Type /XObject /Subtype /Image /Width %d /Height %d "
                "/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length %d >>\nstream\n"
                % (width, height, len(jpeg))
            ).encode("ascii"))
            handle.write(jpeg)
            handle.write(b"\nendstream")
            end()

        size = 3 + 3 * count
        xref_offset = handle.tell()
        handle.write(("xref\n0 %d\n" % size).encode("ascii"))
        handle.write(b"0000000000 65535 f \n")
        for object_id in range(1, size):
            handle.write(("%010d 00000 n \n" % offsets.get(object_id, 0)).encode("ascii"))
        handle.write((
            "trailer\n<< /Size %d /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n"
            % (size, xref_offset)
        ).encode("ascii"))


def main():
    if len(sys.argv) < 2:
        raise SystemExit("manifest path is required")
    with open(sys.argv[1], "r", encoding="utf-8") as handle:
        data = json.load(handle)

    items = data.get("images") or []
    if not isinstance(items, list) or not items:
        raise SystemExit("no images to merge")
    if len(items) > 500:
        raise SystemExit("too many images")

    normalized = []
    for item in items:
        candidate = item.get("path") if isinstance(item, dict) else None
        if not isinstance(candidate, str) or not os.path.isfile(candidate):
            raise SystemExit("missing image: %s" % candidate)
        normalized.append({"path": candidate})

    output = data.get("output")
    if not isinstance(output, str) or not output:
        raise SystemExit("output path is required")

    dpi = float(data.get("dpi") or 150.0)
    if dpi < 24 or dpi > 600:
        dpi = 150.0

    write_pdf(normalized, output, dpi)
    print(json.dumps({"ok": True, "pages": len(normalized)}))


main()
