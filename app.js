import { createWebsiteApp } from './src/http/website-server.js';
const {server}=await createWebsiteApp();
server.listen(Number(process.env.PORT||3000));
