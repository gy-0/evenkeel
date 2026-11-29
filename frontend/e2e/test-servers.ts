// Only a local port pair is configurable: never accept a host, URL, or shell argument.
export function basePort(value: string | undefined): number {
  if (value === undefined) return 8765;
  if (!/^[1-9][0-9]{3,4}$/.test(value) || Number(value) < 1024 || Number(value) > 65534)
    throw new Error("PW_BASE_PORT must be a decimal port from 1024 to 65534 (the next port runs thin history).");
  return Number(value);
}

export const primaryPort = basePort(process.env.PW_BASE_PORT);
export const origin = (port: number) => `http://localhost:${port}`;
export const thinURL = origin(primaryPort + 1);
