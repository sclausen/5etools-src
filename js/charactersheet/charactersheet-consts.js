export const SCHEMA_VERSION = 2;

export const MODIFIER_MODE__BONUS = "bonus";
export const MODIFIER_MODE__SET = "set";

export const AC_FORMULA__STANDARD = "standard";

export const AC_FORMULAS = {
	[AC_FORMULA__STANDARD]: {name: "10 + DEX", base: 10, abilities: ["dex"]},
	"dexCon": {name: "10 + DEX + CON", base: 10, abilities: ["dex", "con"]},
	"dexWis": {name: "10 + DEX + WIS", base: 10, abilities: ["dex", "wis"]},
	"dexCha": {name: "10 + DEX + CHA", base: 10, abilities: ["dex", "cha"]},
	"dex13": {name: "13 + DEX", base: 13, abilities: ["dex"]},
};

export const PAGE__CLASS_FEATURE = "classfeature";
export const PAGE__SUBCLASS_FEATURE = "subclassfeature";

export const ORIGIN__CLASS = "class";
export const ORIGIN__BACKGROUND = "background";
export const ORIGIN__SPECIES = "species";
export const ORIGIN__ITEM = "item";
export const ORIGIN_PREFIX__FEAT = "feat:";
export const ORIGIN_PREFIX__SUBCLASS = "subclass:";

export const SOURCE_KEY__CUSTOM = "custom";

export const DEFENSE_PROPS = ["resist", "immune", "vulnerable", "conditionImmune"];

export const PROF_LEVEL__NONE = 0;
export const PROF_LEVEL__PROFICIENT = 1;
export const PROF_LEVEL__EXPERTISE = 2;

export const RECHARGE__NONE = "none";
export const RECHARGE__REST_SHORT = "restShort";
export const RECHARGE__REST_LONG = "restLong";

export const RECHARGES = [RECHARGE__REST_SHORT, RECHARGE__REST_LONG, RECHARGE__NONE];

export const KEY__UNARMED_STRIKE = "unarmed";

export const MAX_LEVEL = 20;
export const MAX_ABILITY_SCORE = 20;
export const MIN_MULTICLASS_SCORE = 13;

export const SKILL_TO_FOUNDRY = {
	"acrobatics": "acr",
	"animal handling": "ani",
	"arcana": "arc",
	"athletics": "ath",
	"deception": "dec",
	"history": "his",
	"insight": "ins",
	"intimidation": "itm",
	"investigation": "inv",
	"medicine": "med",
	"nature": "nat",
	"perception": "prc",
	"performance": "prf",
	"persuasion": "per",
	"religion": "rel",
	"sleight of hand": "slt",
	"stealth": "ste",
	"survival": "sur",
};

export const FOUNDRY_ITEM_KEY_TO_PROPS = [
	{re: /^system\.attributes\.ac\.bonus$/, props: ["bonusAc"]},
	{re: /^system\.(?:bonuses\.abilities|abilities\.[a-z]{3}\.bonuses)\.save$/, props: ["bonusSavingThrow"]},
	{re: /^system\.bonuses\.abilities\.check$/, props: ["bonusAbilityCheck"]},
	{re: /^system\.attributes\.movement\./, props: ["modifySpeed"]},
	{re: /^system\.traits\.dr\.value$/, props: ["resist"]},
	{re: /^system\.traits\.di\.value$/, props: ["immune"]},
	{re: /^system\.traits\.ci\.value$/, props: ["conditionImmune"]},
	{re: /^system\.bonuses\.[mr]sak\.attack$/, props: ["bonusSpellAttack"]},
	{re: /^system\.bonuses\.spell\.dc$/, props: ["bonusSpellSaveDc"]},
];

export const MAX_ATTUNED = 3;
export const MAX_EXHAUSTION = 6;
export const MAX_DEATH_SAVES = 3;
export const MIN_CONCENTRATION_DC = 10;
export const MAX_CONCENTRATION_DC = 30;

export const DICE_MODE__DIGITAL = "digital";
export const DICE_MODE__PHYSICAL = "physical";

export const DICE_MODES = [DICE_MODE__DIGITAL, DICE_MODE__PHYSICAL];
