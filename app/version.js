import manifest from '../package.json';
// Keep the login, password-change and workspace version in sync.
export const appVersion='v'+manifest.version.replace(/\.0$/,'');
