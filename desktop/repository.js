// Plymentor's repositories on GitHub: each system's releases — which its updates come from (updates.js) — and the source
// code they are built from.
export const OWNER = 'zomBeeone';
export const REPOSITORIES = { win32: 'plymentor', linux: 'plymentor-linux' };
export const repository = (platform = process.platform) => REPOSITORIES[platform] || REPOSITORIES.win32;
export const repositoryUrl = platform => `https://github.com/${OWNER}/${repository(platform)}`;
