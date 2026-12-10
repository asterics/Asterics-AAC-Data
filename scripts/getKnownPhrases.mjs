import { readFile, readdir } from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const OUTPUT_FILENAME = "known_phrases.json";
const CUSTOM_OUTPUT_FILENAME = "known_phrases_custom.json";
const READABLE_FOLDER = "live_readable";
const READABLE_SUFFIX = ".readable.json";
const TTS_TEST_PHRASES_FILE = "../live_tts_test_phrases.json";
const APP_LANG_DIRECTORY = "../../Asterics-AAC/app/lang";

/**
 * Aggregates labels by locale from live_metadata.json and all referenced JSON files
 * @param {string} masterFilePath - absolute or relative path to live_metadata.json
 * @param {string[]} [names] - metadata names to include, ignoring case
 * @param {string[]} [languages] - languages to include
 */
async function aggregateLabels(masterFilePath, names, languages) {
    const finalLabels = new Set(); // { locale: [labels...] }
    const nameSet = names === undefined ? undefined : new Set(names.map(name => name.toLowerCase()));

    try {
        // Resolve master file relative to script location
        const masterPath = path.resolve(__dirname, masterFilePath);

        // 1️⃣ Read live_metadata.json
        const masterDataRaw = await readFile(masterPath, 'utf-8');
        const masterData = JSON.parse(masterDataRaw);

        for (const item of masterData) {
            if (!item.url) continue;
            if (nameSet !== undefined) {
                const itemNames = typeof item.name === 'string'
                    ? [item.name]
                    : Object.values(item.name || {});
                if (!itemNames.some(name => typeof name === 'string' && nameSet.has(name.toLowerCase()))) continue;
            }

            // 2️⃣ Resolve URL relative to master file
            const jsonPath = path.resolve(path.dirname(masterPath), item.url);

            // 3️⃣ Read each referenced JSON
            console.log("working on", jsonPath)
            let contentRaw = await readFile(jsonPath, 'utf-8');
            contentRaw = contentRaw.replace(/^\uFEFF/, '').trim();
            const content = JSON.parse(contentRaw);

            // 4️⃣ Extract grids
            const grids = content.grids || [];
            for (const grid of grids) {
                const elements = grid.gridElements || [];
                for (const el of elements) {
                    const labelObj = el.label || {};
                    if (languages) {
                        for (let lang of languages) {
                            let text = normalizeText(labelObj[lang]);
                            if (text) {
                                finalLabels.add(text);
                            }
                        }
                    } else {
                        for (let text of Object.values(labelObj)) {
                            text = normalizeText(text);
                            if (text) {
                                finalLabels.add(text);
                            }
                        }
                    }

                }
            }
        }

        // add live_test_tts_phrases.json
        console.log(`reading tts test phrases from ${TTS_TEST_PHRASES_FILE}...`);
        const ttsTestPhrasesPath = path.resolve(__dirname, TTS_TEST_PHRASES_FILE);
        const testPhrasesString = await readFile(ttsTestPhrasesPath, 'utf-8');
        const testPhrasesObject = JSON.parse(testPhrasesString);
        const testPhrases = Object.values(testPhrasesObject);
        console.log(`adding ${testPhrases.length} tts test phrases...`);
        testPhrases.forEach(phrase => finalLabels.add(normalizeText(phrase)));

        console.log(`adding "thisIsAnEnglishSentence" test phrases...`);
        const appLangDirectory = path.resolve(__dirname, APP_LANG_DIRECTORY);
        let languageFiles = [];
        try {
            languageFiles = await readdir(appLangDirectory, { withFileTypes: true });
        } catch (err) {
            if (err.code !== 'ENOENT') throw err;
        }

        for (const languageFile of languageFiles) {
            if (!languageFile.isFile() || !languageFile.name.toLowerCase().endsWith('.json')) continue;

            let languageFileRaw;
            try {
                languageFileRaw = await readFile(path.join(appLangDirectory, languageFile.name), 'utf-8');
            } catch (err) {
                if (err.code === 'ENOENT') continue;
                throw err;
            }

            const languageData = JSON.parse(languageFileRaw.replace(/^\uFEFF/, '').trim());
            const phrase = normalizeText(languageData.thisIsAnEnglishSentence);
            if (phrase) {
                finalLabels.add(phrase);
            }
        }

        return Array.from(finalLabels).sort();
    } catch (err) {
        console.error('Error aggregating labels:', err);
        throw err;
    }
}

/**
 * Generate known phrases for all configurations or only the specified names.
 * @param {string[]} [names] - metadata names to include, ignoring case
 */
export async function getKnownPhrases(names, languages) {
    if (names !== undefined && (!Array.isArray(names) || !names.every(name => typeof name === 'string'))) {
        throw new TypeError('names must be an array of strings');
    }

    // live_metadata.json is assumed to be in the parent folder of scripts/
    const masterFile = '../live_metadata.json';
    const result = await aggregateLabels(masterFile, names, languages);
    const outputFilename = names === undefined ? OUTPUT_FILENAME : CUSTOM_OUTPUT_FILENAME;
    const readableFilename = names === undefined
        ? OUTPUT_FILENAME + READABLE_SUFFIX
        : "known_phrases_custom.readable.json";

    fs.writeFileSync(path.join(__dirname, "..", outputFilename), JSON.stringify(result));
    fs.writeFileSync(path.join(__dirname, "..", READABLE_FOLDER, readableFilename), JSON.stringify(result, null, 2));
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
    await getKnownPhrases();
}

/**
 * Normalize a string for hashing / known phrases
 * - trims leading/trailing whitespace
 * - lowercases everything
 * - unifies accents / diacritics
 * - removes duplicate spaces
 * - keeps only letters and numbers (Unicode-aware)
 * @param {string} text
 * @returns {string} normalized text
 */
function normalizeText(text) {
    if (typeof text !== 'string') return '';

    // 1. Canonical Unicode form (compatibility + width normalization)
    let normalized = text
        .normalize('NFKC')
        .trim()
        .toLowerCase();

    // 2. Decompose characters so accents become removable marks
    normalized = normalized
        .normalize('NFKD')
        .replace(/\p{M}/gu, '');

    // 3. Keep only letters, numbers, and spaces (Unicode-aware)
    // \p{L} = any kind of letter, \p{N} = any kind of number
    // u flag = Unicode
    normalized = normalized.replace(/[^\p{L}\p{N}\s]/gu, '');

    // 4. Replace multiple spaces with single space
    normalized = normalized.replace(/\s+/g, ' ');

    // 5. Trim again just in case
    normalized = normalized.trim();

    return normalized;
}