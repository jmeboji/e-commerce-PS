function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

export const env = {
  PRODUCTS_URL: requireEnv("NEXT_PUBLIC_PRODUCTS_URL"),
  CART_URL: requireEnv("NEXT_PUBLIC_CART_URL"),
  ORDERS_URL: requireEnv("NEXT_PUBLIC_ORDERS_URL"),
  RECOMMENDATIONS_URL: requireEnv("NEXT_PUBLIC_RECOMMENDATIONS_URL"),
  INVENTORY_URL: requireEnv("NEXT_PUBLIC_INVENTORY_URL"),
  USERS_URL: requireEnv("NEXT_PUBLIC_USERS_URL"),
  // No NEXT_PUBLIC_ prefix: a secret, never sent to the browser.
  SERVICE_TOKEN: requireEnv("SERVICE_TOKEN"),
};
