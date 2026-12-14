export function isLocalMenuCreateEnabledV2(
  server: string,
  development: boolean,
): boolean {
  return (
    development === true &&
    typeof server === "string" &&
    /^http:\/\/(?:localhost|127\.0\.0\.1):8080\/?$/.test(server)
  );
}