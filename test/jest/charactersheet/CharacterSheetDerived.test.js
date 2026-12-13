import {getCharacter, getFeatByUid, getItem, pLoadTestData} from "./charactersheet-test-util.js";

beforeAll(async () => pLoadTestData());

const abilityScores = {str: 12, dex: 16, con: 14, int: 12, wis: 16, cha: 16};

const getChar = ({state = {}, subclass = null, feat = null, ...rest}) => {
	const char = getCharacter({...rest, state: {abilityScores, ...state}});
	if (subclass) char.doChoose(it => it.type === "subclass", [subclass]);
	if (feat) {
		char.comp.addCollectionItem("feats", {ref: {name: feat.split("|")[0], source: feat.split("|")[1]}});
		char.resolved.feats[char.comp.state.feats[0].id] = getFeatByUid(feat);
	}
	return char;
};
const getDerived = opts => getChar(opts).getDerived();
const getItems = (...names) => names.mergeMap((name, i) => ({[`i${i}`]: {ent: getItem(...[name].flat()), isAttuned: true}}));

describe("Speed", () => {
	it.each([
		["Monk", 1, 30],
		["Monk", 2, 40],
		["Monk", 6, 45],
		["Monk", 18, 60],
	])("Derives that of a %s of level %i", (cls, level, expected) => {
		expect(getDerived({cls, level}).speed.total).toBe(expected);
	});

	it("Names the source, and is not a manual modification", () => {
		const {speed} = getDerived({cls: "Monk", level: 2});
		expect(speed.parts).toContainEqual({label: "Unarmored Movement", value: 10});
		expect(speed.isModified).toBe(false);
	});

	it("Considers armor and shields", () => {
		expect(getDerived({cls: "Monk", level: 2, items: getItems("Shield")}).speed.total).toBe(30);
		expect(getDerived({cls: "Monk", level: 2, items: getItems("Leather Armor")}).speed.total).toBe(30);
	});

	it("Applies the strength requirement of armor", () => {
		expect(getDerived({cls: "Fighter", items: getItems("Plate Armor")}).speed.total).toBe(20);
		expect(getDerived({cls: "Fighter", items: getItems("Plate Armor"), state: {abilityScores: {...abilityScores, str: 15}}}).speed.total).toBe(30);
	});

	it("Applies items", () => {
		expect(getDerived({cls: "Fighter", items: getItems(["Winged Boots", "XDMG"])}).speedsOther).toEqual(["Fly 30 ft."]);
		expect(getDerived({cls: "Fighter", items: getItems(["Boots of Striding and Springing", "XDMG"])}).speed.total).toBe(30);
	});
});

describe("Armor class", () => {
	it("Uses the chosen formula", () => {
		expect(getDerived({cls: "Monk"}).ac.total).toBe(13);
		expect(getDerived({cls: "Monk", state: {acFormula: "dexWis"}}).ac.total).toBe(16);
		expect(getDerived({cls: "Monk", state: {acFormula: "dexWis"}, items: getItems("Chain Shirt")}).ac.total).toBe(15);
	});
});

describe("Other values", () => {
	it("Applies ability scores of items", () => {
		const items = getItems(["Amulet of Health", "XDMG"]);
		expect(getDerived({cls: "Fighter", items}).abilities.con.score.total).toBe(19);
		expect(getDerived({cls: "Fighter", items, state: {abilityScores: {...abilityScores, con: 20}}}).abilities.con.score.total).toBe(20);
	});

	it("Ignores items which are not attuned", () => {
		const items = {a: {ent: getItem("Amulet of Health", "XDMG"), isAttuned: false}};
		expect(getDerived({cls: "Fighter", items}).abilities.con.score.total).toBe(14);
	});

	it("Applies item bonuses to checks and resistances", () => {
		const {skills, saves} = getDerived({cls: "Fighter", items: getItems(["Stone of Good Luck", "XDMG"])});
		expect([skills.arcana.total, saves.int.total]).toEqual([2, 2]);
		expect(getDerived({cls: "Fighter", items: getItems(["Brooch of Shielding", "XDMG"])}).defenses.resist).toEqual(["force"]);
	});
});

describe("Senses", () => {
	it("Applies those of a feat", () => {
		expect(getDerived({cls: "Fighter", feat: "blind fighting|xphb"}).senses).toEqual(["Blindsight 10 ft."]);
	});

	it("Uses the highest range of each sense", () => {
		const char = getChar({cls: "Fighter", feat: "blind fighting|xphb"});
		char.resolved.species = {...char.resolved.species, darkvision: 60, blindsight: 30};
		expect(char.getDerived().senses).toEqual(["Darkvision 60 ft.", "Blindsight 30 ft."]);
	});
});

describe("Proficiencies", () => {
	it("Offers the expertise of a feat in proficient skills only", () => {
		const char = getChar({cls: "Rogue", level: 4, feat: "skill expert|xphb"});
		const getExpertise = () => char.getGrants().choices.filter(it => it.type === "expertise");
		char.doChoose(it => it.type === "skill" && it.owner === "class", ["stealth", "acrobatics", "insight", "deception"]);
		expect(getExpertise().map(it => it.from)).toEqual([["acrobatics", "deception", "insight", "stealth"]]);
		char.comp.setChoice(getExpertise()[0].key, ["stealth"]);
		expect(char.getDerived().skills.stealth.profLevel).toBe(2);
	});
});

describe("Proficiency sources", () => {
	const getSources = (char, skill) => char.getDerived().skills[skill].profSources;

	it("Names the species, background, and class", () => {
		const char = getChar({cls: "Cleric", background: "Acolyte", species: "Elf; High Elf Lineage"});
		char.doChoose(it => it.type === "skill" && it.owner === "species", ["perception"]);
		char.doChoose(it => it.type === "skill" && it.owner === "class", ["insight", "medicine"]);
		expect(getSources(char, "perception")).toEqual(["Elf; High Elf Lineage"]);
		expect(getSources(char, "insight")).toEqual(["Cleric", "Acolyte"]);
		expect(getSources(char, "stealth")).toEqual([]);
		expect(char.getDerived().saves.wis.profSources).toEqual(["Cleric"]);
	});

	it("Names feats, and what granted them", () => {
		const char = getChar({species: "Human"});
		char.doChoose(it => it.type === "feat", ["skilled|xphb"]);
		char.doChoose(it => it.type === "skillTool", ["stealth"]);
		expect(getSources(char, "stealth")).toEqual(["Skilled (Human)"]);
	});

	it("Includes the source in the breakdown", () => {
		const getLabel = char => char.getDerived().skills.religion.parts.at(-1).label;
		expect(getLabel(getChar({background: "Acolyte"}))).toBe("Proficiency (Acolyte)");
		expect(getLabel(getChar({background: "Acolyte", state: {proficiencyOverrides: {"skill:religion": 2}}}))).toBe("Expertise (set by hand)");
	});
});
