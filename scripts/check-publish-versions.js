'use strict';

// Compare stable X.Y.Z components, not CLI output strings (e.g. 11.10 > 11.5).
function atLeast(version, floor) {
  if (!/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(version)) return false;
  const parts = version.split('.').map(Number);
  for (let i = 0; i < floor.length; i++) {
    if (parts[i] !== floor[i]) return parts[i] > floor[i];
  }
  return true;
}

const [node, npm] = process.argv.slice(2);
if (!atLeast(node?.replace(/^v/, ''), [22, 14, 0]) || !atLeast(npm, [11, 5, 1])) {
  console.error(`Publishing requires Node >=22.14.0 and npm >=11.5.1 (got ${node}, ${npm}).`);
  process.exitCode = 1;
}
