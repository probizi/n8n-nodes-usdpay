import { analyzePackage } from '@n8n/scan-community-package/scanner/scanner.mjs';

const sourceResult = await analyzePackage(process.cwd(), [
	'credentials/**/*.ts',
	'nodes/**/*.ts',
	'nodes/**/*.json',
	'package.json',
]);
const distResult = await analyzePackage(process.cwd(), ['dist/**/*.js', 'package.json']);

if (!sourceResult.passed || !distResult.passed) {
	if (!sourceResult.passed) {
		console.error(sourceResult.message);
		if (sourceResult.details) console.error(sourceResult.details);
	}
	if (!distResult.passed) {
		console.error(distResult.message);
		if (distResult.details) console.error(distResult.details);
	}
	process.exit(1);
}

console.log('USDPAY source and dist passed the official n8n community package scanner.');
