// Which tool each npm package, GitHub language or live-site address stands for.
// [stack id, simple-icons slug, label, packages]. A tool found in a public repo is added to its card by itself.
export const PACKAGES = [
  ["frontend", "react", "React", ["react"]],
  ["frontend", "nextdotjs", "Next.js", ["next"]],
  ["frontend", "tailwindcss", "Tailwind CSS", ["tailwindcss", "@tailwindcss/vite", "@tailwindcss/postcss", "@tailwindcss/turbopack"]],
  ["frontend", "redux", "Redux", ["redux", "@reduxjs/toolkit", "react-redux"]],
  ["frontend", "framer", "Framer Motion", ["framer-motion", "motion"]],
  ["frontend", "axios", "Axios", ["axios"]],
  ["frontend", "gsap", "GSAP", ["gsap"]],
  ["frontend", "reactrouter", "React Router", ["react-router", "react-router-dom"]],
  ["frontend", "mui", "Material UI", ["@mui/material"]],
  ["frontend", "bootstrap", "Bootstrap", ["bootstrap", "react-bootstrap"]],
  ["frontend", "threedotjs", "Three.js", ["three"]],
  ["frontend", "reacthookform", "Hook Form", ["react-hook-form"]],
  ["backend", "nodedotjs", "Node.js", ["express", "nodemon", "fastify", "koa"]],
  ["backend", "express", "Express", ["express"]],
  ["backend", "mongodb", "MongoDB", ["mongodb", "mongoose"]],
  ["backend", "mongoose", "Mongoose", ["mongoose"]],
  ["backend", "firebase", "Firebase", ["firebase", "firebase-admin"]],
  ["backend", "jsonwebtokens", "JWT", ["jsonwebtoken", "jose"]],
  ["backend", "cloudinary", "Cloudinary", ["cloudinary"]],
  ["backend", "multer", "Multer", ["multer"]],
  ["backend", "zod", "Zod", ["zod"]],
  ["backend", "socketdotio", "Socket.IO", ["socket.io", "socket.io-client"]],
  ["backend", "razorpay", "Razorpay", ["razorpay"]],
  ["backend", "stripe", "Stripe", ["stripe"]],
  ["backend", "prisma", "Prisma", ["prisma", "@prisma/client"]],
  ["backend", "postgresql", "PostgreSQL", ["pg", "postgres"]],
  ["backend", "mysql", "MySQL", ["mysql", "mysql2"]],
  ["backend", "supabase", "Supabase", ["@supabase/supabase-js"]],
  ["tools", "vite", "Vite", ["vite"]],
  ["tools", "eslint", "ESLint", ["eslint"]],
];
export const LANGUAGES = {
  JavaScript: ["javascript", "JavaScript"], TypeScript: ["typescript", "TypeScript"], Python: ["python", "Python"], HTML: ["html5", "HTML5"], CSS: ["css", "CSS3"],
  SCSS: ["sass", "Sass"], Java: ["openjdk", "Java"], PHP: ["php", "PHP"], "C++": ["cplusplus", "C++"], C: ["c", "C"], Go: ["go", "Go"], Rust: ["rust", "Rust"], Kotlin: ["kotlin", "Kotlin"], Dart: ["dart", "Dart"],
};
export const HOSTS = [[/\.vercel\.app\b/, "vercel", "Vercel"], [/\.netlify\.app\b/, "netlify", "Netlify"]];

/** repos: [{ languages: [name], homepage, packages: [name] }] -> [{ stack, slug, label, repos }], most used first */
export function findSkills(repos) {
  const found = new Map();
  for (const repo of repos) {
    const hits = [
      ...repo.languages.filter((l) => LANGUAGES[l]).map((l) => ["frontend", ...LANGUAGES[l]]),
      ...PACKAGES.filter(([, , , names]) => names.some((n) => repo.packages.includes(n))),
      ...HOSTS.filter(([address]) => address.test(repo.homepage ?? "")).map(([, slug, label]) => ["tools", slug, label]),
    ];
    for (const [stack, slug, label] of hits) {
      if (!found.has(slug)) found.set(slug, { stack, slug, label, repos: 0 });
      found.get(slug).repos++;
    }
  }
  return [...found.values()].sort((a, b) => b.repos - a.repos || a.label.localeCompare(b.label));
}
