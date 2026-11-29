#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

const manifestPath = path.join(rootDir, 'manifest.json');
const pkgPath = path.join(rootDir, 'package.json');
const readmePath = path.join(rootDir, 'README.md');

const bumpType = (process.argv[2] || 'patch').toLowerCase();

if (!fs.existsSync(manifestPath)) {
  console.error('Error: manifest.json not found at', manifestPath);
  process.exit(1);
}

const manifestRaw = fs.readFileSync(manifestPath, 'utf8');
const manifest = JSON.parse(manifestRaw);
const currentVersion = manifest.version || '1.0.0';

function incrementVersion(version, type) {
  const parts = version.split('.').map(p => parseInt(p, 10));
  while (parts.length < 3) parts.push(0);

  if (type === 'major') {
    parts[0] += 1;
    parts[1] = 0;
    parts[2] = 0;
  } else if (type === 'minor') {
    parts[1] += 1;
    parts[2] = 0;
  } else if (type === 'patch') {
    parts[2] += 1;
  } else if (/^\d+(\.\d+)+$/.test(type)) {
    return type;
  } else {
    console.error(`Invalid bump type "${type}". Use "patch", "minor", "major", or a specific version like "1.2.3".`);
    process.exit(1);
  }

  return parts.join('.');
}

const nextVersion = incrementVersion(currentVersion, bumpType);

manifest.version = nextVersion;
fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8');

if (fs.existsSync(pkgPath)) {
  const pkgRaw = fs.readFileSync(pkgPath, 'utf8');
  const pkg = JSON.parse(pkgRaw);
  pkg.version = nextVersion;
  fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n', 'utf8');
}

if (fs.existsSync(readmePath)) {
  const readmeRaw = fs.readFileSync(readmePath, 'utf8');
  const updatedReadme = readmeRaw.replace(
    /https:\/\/img\.shields\.io\/badge\/version-[0-9]+(?:\.[0-9]+)+-blue\.svg/,
    `https://img.shields.io/badge/version-${nextVersion}-blue.svg`
  );
  if (updatedReadme !== readmeRaw) {
    fs.writeFileSync(readmePath, updatedReadme, 'utf8');
  }
}

console.log(`✓ Version updated from ${currentVersion} to ${nextVersion} (manifest.json, package.json, README.md)`);
