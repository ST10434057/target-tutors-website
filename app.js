// Target Tutors Node.js startup (ESM). DirectAdmin/CloudLinux should use passenger.cjs as the configured startup file.
import { createApp } from './src/http/server.js';
const {server}=await createApp();
const port=Number(process.env.PORT||3000);
if(!server.listening)server.listen(port);
export default server;
