"""Regenerate the frozen v5 transcripts independently of the plugin."""

import ctypes as C
import ctypes.util
import hashlib
import hmac
import json
import struct
import sys


library = sys.argv[1] if len(sys.argv) > 1 else ctypes.util.find_library('crypto')
if not library:
    raise SystemExit('libcrypto not found; pass its path as the first argument')
lib = C.CDLL(library)
P, I, Q = C.c_void_p, C.c_int, C.POINTER(C.c_int)


def fn(name, result, *args):
    func = getattr(lib, name)
    func.restype = result
    func.argtypes = args
    return func


new = fn('EVP_CIPHER_CTX_new', P)
free = fn('EVP_CIPHER_CTX_free', None, P)
aes = fn('EVP_aes_256_gcm', P)
init = fn('EVP_EncryptInit_ex', I, P, P, P, P, P)
update = fn('EVP_EncryptUpdate', I, P, P, Q, P, I)
final = fn('EVP_EncryptFinal_ex', I, P, P, Q)
ctrl = fn('EVP_CIPHER_CTX_ctrl', I, P, I, I, P)
EVP_CTRL_GCM_GET_TAG = 0x10


def gcm(key, nonce, aad, frame):
    out = C.create_string_buffer(len(frame) + 16)
    tag = C.create_string_buffer(16)
    n = I()
    ctx = new()
    if not ctx:
        raise MemoryError('EVP_CIPHER_CTX_new failed')
    try:
        if init(ctx, aes(), None, key, nonce) != 1:
            raise RuntimeError('EVP_EncryptInit_ex failed')
        if update(ctx, None, C.byref(n), aad, len(aad)) != 1:
            raise RuntimeError('EVP_EncryptUpdate failed for AAD')
        if update(ctx, out, C.byref(n), frame, len(frame)) != 1:
            raise RuntimeError('EVP_EncryptUpdate failed for frame')
        size = n.value
        if final(ctx, C.byref(out, size), C.byref(n)) != 1:
            raise RuntimeError('EVP_EncryptFinal_ex failed')
        if ctrl(ctx, EVP_CTRL_GCM_GET_TAG, len(tag), tag) != 1:
            raise RuntimeError('EVP_CTRL_GCM_GET_TAG failed')
        return out.raw[:size + n.value], tag.raw
    finally:
        free(ctx)


def vector(i):
    password = 'café🔐'.encode()
    plain = ('界' * 85).encode()
    salt = bytes(range(32))
    nonce = bytes(range(i, i + 12))

    length = 4 + len(plain)
    exponent = length.bit_length() - 1
    mask = (1 << (exponent - exponent.bit_length())) - 1
    frame = (struct.pack('>I', len(plain)) + plain).ljust((length + mask) & ~mask, b'\0')
    if i < 3:
        params = struct.pack('>I4x', 100000)
        ikm = hashlib.pbkdf2_hmac(('sha256', 'sha512')[i - 1], password, salt, 100000, 32)
    else:
        params = struct.pack('>BHH3x', 15, 8, 3)
        ikm = hashlib.scrypt(password, salt=salt, n=32768, r=8, p=3, maxmem=128 << 20, dklen=32)

    header = b'HBE5' + bytes([5, i, 1, 1]) + params
    aad = header + salt + nonce
    prk = hmac.digest(aad, ikm, 'sha256')
    enc_key = hmac.digest(prk, b'hexo-blog-encrypt:v5:enc\x01', 'sha256')
    commitment = hmac.digest(prk, b'hexo-blog-encrypt:v5:cmt\x01', 'sha256')
    auth = aad + commitment
    ciphertext, tag = gcm(enc_key, nonce, auth, frame)
    envelope = header + commitment + ciphertext + tag
    fields = {
        'password': password, 'plain': plain, 'salt': salt, 'nonce': nonce,
        'frame': frame, 'header': header, 'aad': aad, 'ikm': ikm, 'prk': prk,
        'encKey': enc_key, 'commitment': commitment, 'auth': auth,
        'ciphertext': ciphertext, 'tag': tag, 'envelope': envelope,
    }
    return {name: value.hex() for name, value in fields.items()}


if __name__ == '__main__':
    print(json.dumps([vector(i) for i in (1, 2, 3)], indent=2))
