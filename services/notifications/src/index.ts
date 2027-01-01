import { env } from "./config/env.js";
import { createApp } from "./app.js";

const app = createApp();

app.listen(env.PORT, env.HOST, () => {
  console.log(`notifications service listening on http://${env.HOST}:${env.PORT}`);
});
