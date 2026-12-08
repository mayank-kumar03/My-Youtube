import mongoose from "mongoose";
import { DB_NAME } from "../constant.js";

// Works with both styles of MONGODB_URI:
//   mongodb+srv://user:pass@cluster.mongodb.net            -> adds /You-Tube
//   mongodb+srv://user:pass@cluster.mongodb.net/?retryWrites=true  -> keeps options
const buildMongoUri = (uri) => {
  if (!uri) throw new Error("MONGODB_URI is not set");
  const [base, query] = uri.split("?");
  const cleanBase = base.replace(/\/+$/, "");
  return `${cleanBase}/${DB_NAME}${query ? `?${query}` : ""}`;
};

const connectDB = async () => {
  try {
    const connectionInstance = await mongoose.connect(
      buildMongoUri(process.env.MONGODB_URI)
    );
    console.log(
      `\n MongoDB connected !! DB HOST: ${connectionInstance.connection.host}`
    );
  } catch (error) {
    console.log("MONGODB connection FAILED ", error);
    process.exit(1);
  }
};

export default connectDB;
