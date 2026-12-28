# AI provider logos

SVG brand marks from [@lobehub/icons](https://github.com/lobehub/lobe-icons)
(`@lobehub/icons-static-svg`), MIT licensed. See `LICENSE-lobehub-icons`.

They are bundled here so the UI never loads images from a third-party CDN.
Each logo is a trademark of its owner and is used only to identify that
provider; no endorsement is implied.

Files are named by Tagent provider ID (see `app/providers/registry.py`).
Update with:

    npm pack @lobehub/icons-static-svg@latest && tar -xzf lobehub-icons-static-svg-*.tgz
    # then copy package/icons/<name>.svg to <provider-id>.svg
