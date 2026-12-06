/**
 * .what = extract the cdp port from a ws endpoint url
 * .why = describe names the port beside tree + session, so a human maps tree → port
 */
export const asCdpPortFromWsEndpoint = (input: {
  wsEndpoint: string;
}): string | null => {
  const match = input.wsEndpoint.match(/^wss?:\/\/[^/:]+:(\d+)\//);
  return match?.[1] ?? null;
};
