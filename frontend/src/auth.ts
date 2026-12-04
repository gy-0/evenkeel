import { startAuthentication, startRegistration } from "@simplewebauthn/browser";
import { getJson, postJson, type ApiError, type Member } from "./api";

export type MeResponse = { user: Member | null; accounts_enabled: boolean };
export const fetchMe = () => getJson<MeResponse>("/api/me").catch(() => ({ user: null, accounts_enabled: false }) as MeResponse);

const cancelled = (e: unknown) => e instanceof Error && (e.name === "NotAllowedError" || e.name === "AbortError");

/** Create an account with a new passkey (Face ID, Touch ID, Windows Hello, a phone or a security key). */
export async function signUp(name: string): Promise<Member | null> {
  const options = await postJson<Parameters<typeof startRegistration>[0]["optionsJSON"]>("/api/auth/register/options", { name });
  let credential;
  try { credential = await startRegistration({ optionsJSON: options }); } catch (e) {
    if (cancelled(e)) return null;
    throw { code: "passkey", message: "Your device couldn't create a passkey. Try another browser or device.", details: [] } as ApiError;
  }
  return (await postJson<{ user: Member }>("/api/auth/register/verify", credential)).user;
}

/** Sign in with a passkey saved on this device, or one nearby (a phone via QR code). */
export async function signIn(): Promise<Member | null> {
  const options = await postJson<Parameters<typeof startAuthentication>[0]["optionsJSON"]>("/api/auth/login/options", {});
  let credential;
  try { credential = await startAuthentication({ optionsJSON: options }); } catch (e) {
    if (cancelled(e)) return null;
    throw { code: "passkey", message: "That passkey didn't work. Try again.", details: [] } as ApiError;
  }
  return (await postJson<{ user: Member }>("/api/auth/login/verify", credential)).user;
}

export const signOut = () => postJson("/api/auth/logout", {});

export type AuthProviders = { passkey: boolean; password: boolean; google: boolean; apple: boolean };
export const fetchProviders = () =>
  getJson<AuthProviders>("/api/auth/providers").catch(() => ({ passkey: true, password: true, google: false, apple: false }));

export async function signUpPassword(email: string, password: string, name: string): Promise<Member> {
  return (await postJson<{ user: Member }>("/api/auth/password/register", { email, password, name })).user;
}

export async function signInPassword(email: string, password: string): Promise<Member> {
  return (await postJson<{ user: Member }>("/api/auth/password/login", { email, password })).user;
}

/** Turn on push notifications for this device. Returns false when the browser can't or the person said no. */
export async function enablePush(): Promise<boolean> {
  if (!("serviceWorker" in navigator) || !("PushManager" in window)) return false;
  const { key } = await getJson<{ key: string | null }>("/api/push/key");
  if (!key) return false;
  if ((await Notification.requestPermission()) !== "granted") return false;
  const reg = await navigator.serviceWorker.register("/sw.js");
  await navigator.serviceWorker.ready;
  const raw = Uint8Array.from(atob(key.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (key.length % 4)) % 4)), (c) => c.charCodeAt(0));
  const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: raw });
  await postJson("/api/me/push", sub.toJSON());
  return true;
}
