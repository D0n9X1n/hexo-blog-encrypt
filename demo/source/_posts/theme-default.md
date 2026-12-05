---
title: Theme Demo — default
date: 2024-01-01 00:00:00
permalink: /demo/theme/default/
encrypt: true
password: hello
theme: default
tags:
  - theme-demo
---

This is the public preview text for the **default** theme. The encrypted body is below the cut.

<!-- more -->

# Encrypted body — theme: default

The password for this post is `hello` — type it in to decrypt.

In `default`, a wash drops into the field and the label shrinks below it. The caption stays there while the field contains a password.

This post uses **scrypt** (N=32768, r=8, p=3) to derive a base key from your password. HKDF-SHA256 derives a separate key for **AES-256-GCM**. The browser checks the key commitment and authentication tag before it displays the decrypted text.

The plugin links the content-hashed `lib/hbe.<hex10>.js` and `css/hbe.<hex10>.css` with SHA-384 integrity checks. You do not need to edit your site theme.

> The secret phrase is **the eagle has landed**.

If you can read this, the `default` theme works correctly with this build of `hexo-blog-encrypt`.
