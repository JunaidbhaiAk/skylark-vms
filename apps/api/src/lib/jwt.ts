import { SignJWT, jwtVerify, importPKCS8, importSPKI, type JWTPayload, type KeyLike } from "jose";
import { readFileSync } from "fs";

let privateKey: KeyLike;
let publicKey: KeyLike;

export async function initKeys(): Promise<void> {
  const privatePath = process.env.JWT_PRIVATE_KEY_PATH;
  const publicPath = process.env.JWT_PUBLIC_KEY_PATH;

  if (!privatePath || !publicPath) {
    throw new Error("JWT_PRIVATE_KEY_PATH and JWT_PUBLIC_KEY_PATH env vars must be set");
  }

  const privatePem = readFileSync(privatePath, "utf8");
  const publicPem = readFileSync(publicPath, "utf8");

  privateKey = await importPKCS8(privatePem, "RS256");
  publicKey = await importSPKI(publicPem, "RS256");
}

export async function signAccessToken(userId: string): Promise<string> {
  return new SignJWT({ sub: userId })
    .setProtectedHeader({ alg: "RS256" })
    .setIssuedAt()
    .setExpirationTime("15m")
    .sign(privateKey);
}

export async function signRefreshToken(userId: string): Promise<string> {
  return new SignJWT({ sub: userId })
    .setProtectedHeader({ alg: "RS256" })
    .setIssuedAt()
    .setExpirationTime("7d")
    .sign(privateKey);
}

export async function verifyToken(token: string): Promise<JWTPayload> {
  const { payload } = await jwtVerify(token, publicKey);
  return payload;
}
