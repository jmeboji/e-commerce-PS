function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

// Server-only settings: no NEXT_PUBLIC_ prefix, so Next never puts them in
// browser code. (apps/web still uses the prefix; renaming it there is a
// separate change.)
export const env = {
  USERS_URL: requireEnv("USERS_URL"),
  PRODUCTS_URL: requireEnv("PRODUCTS_URL"),
  INVENTORY_URL: requireEnv("INVENTORY_URL"),
  ORDERS_URL: requireEnv("ORDERS_URL"),
  SERVICE_TOKEN: requireEnv("SERVICE_TOKEN"),
};
