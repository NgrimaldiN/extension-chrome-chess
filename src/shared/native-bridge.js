// The Cold Turkey bridge needs the nativeMessaging permission. The store package
// ships without it (see scripts/package-extension.mjs), so the bridge is off there.
export function hasNativeBridge(manifest) {
  return Boolean(manifest?.permissions?.includes("nativeMessaging"));
}

export function withoutNativeBridge(manifest) {
  return {
    ...manifest,
    permissions: manifest.permissions.filter((permission) => permission !== "nativeMessaging"),
  };
}
