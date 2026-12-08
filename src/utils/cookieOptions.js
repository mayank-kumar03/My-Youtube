// Frontend (Netlify) and backend (Render) are on different domains,
// so cookies must be sameSite "none" + secure to be sent cross-site.
const cookieOptions = {
  httpOnly: true,
  secure: true,
  sameSite: "none",
};

export { cookieOptions };
