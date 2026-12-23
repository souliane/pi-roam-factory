import { shop } from "./app.js";

const port = 3000;

shop().listen(port, () => console.log(`The shop is open: http://localhost:${port}`));
