import { getKnownPhrases } from './getKnownPhrases.mjs';

const names = [
    "ARASAAC Global Grid Core Communicator",
    "Global-Core Communicator ARASAAC",
    //"CACE-UTAC 2021 - ARASAAC",
    //"CACE-UTAC 2021 ST-G - ARASAAC",
    "AsTeRICS Grid default",
    "Communication in hospital"
];

const languages = ["de", "en", "es"];

await getKnownPhrases(names, languages);
