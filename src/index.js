// must be the first import: loads .env before any other module reads process.env
import "./config/env.js";
import connectDB from "./db/index.js";
import { app } from "./app.js";

const PORT = process.env.PORT || 8000;

connectDB()
  // after connecting a data base it return some promises also
  .then(() => {
    // succesful data connection
    const server = app.listen(PORT, "0.0.0.0", () => {
      console.log(`⚙️ Server is running at port : ${PORT}`);
    });

    server.on("error", (error) => {
      console.log("Server error: ", error);
      process.exit(1);
    });
  })
  .catch((err) => {
    console.log("MONGO db connection failed !!! ", err);
    process.exit(1);
  });
