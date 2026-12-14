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

describe("Proficiency choices", () => {
	const getFrom = (opts, label) => getChar(opts).getGrants().choices.find(it => it.label === label).from;

	it("Uses the tools of the site, without magic items", () => {
		const from = getFrom({cls: "Bard"}, "Tools");
		expect(from).toEqual(expect.arrayContaining(["lute", "viol"]));
		expect(from).not.toContain("horn of valhalla, brass");
	});
});

describe("Proficiencies", () => {
	const getValues = (char, type) => char.getGrants().proficiencies.filter(it => it.type === type).map(it => it.value);
	const getChoices = (char, type) => char.getGrants().choices.filter(it => it.type === type);

	it("Grants those of class and subclass features", () => {
		expect(getValues(getChar({cls: "Rogue", level: 14}), "save")).toEqual(["dex", "int"]);
		expect(getValues(getChar({cls: "Rogue", level: 15}), "save")).toEqual(["dex", "int", "wis", "cha"]);
		expect(getValues(getChar({cls: "Rogue"}), "language")).toContain("thieves' cant");
		expect(getValues(getChar({cls: "Bard", level: 3, subclass: "valor|xphb"}), "armor")).toEqual(expect.arrayContaining(["medium", "shield"]));
		expect(getValues(getChar({cls: "Rogue", level: 3, subclass: "assassin|xphb"}), "tool")).toEqual(expect.arrayContaining(["disguise kit", "poisoner's kit"]));
	});

	it("Grants those of a feature option only if it is chosen", () => {
		const char = getChar({cls: "Cleric"});
		expect(getValues(char, "armor")).not.toContain("heavy");
		char.doChoose(it => it.type === "option", ["Protector"]);
		expect(getValues(char, "armor")).toContain("heavy");
		expect(getValues(char, "weapon")).toContain("martial");
	});

	it("Offers expertise in proficient skills, without offering a skill twice", () => {
		const char = getChar({cls: "Rogue", level: 6});
		char.doChoose(it => it.type === "skill", ["stealth", "acrobatics", "insight", "deception"]);
		expect(getChoices(char, "expertise").map(it => [it.label, it.count])).toEqual([["Expertise (Level 1)", 2], ["Expertise (Level 6)", 2]]);
		char.comp.setChoice(getChoices(char, "expertise")[0].key, ["stealth", "insight"]);
		expect(getChoices(char, "expertise")[1].from).toEqual(["acrobatics", "deception"]);
		expect(char.getDerived().skills.stealth.profLevel).toBe(2);
	});

	it("Includes skills of the background in expertise", () => {
		expect(getChoices(getChar({cls: "Rogue", background: "Acolyte"}), "expertise")[0].from).toEqual(["insight", "religion"]);
	});

	it("Resolves the expertise of feats after that of classes", () => {
		const char = getChar({cls: "Rogue", level: 4, feat: "skill expert|xphb"});
		char.doChoose(it => it.type === "skill" && it.owner === "class", ["stealth", "acrobatics", "insight", "deception"]);
		const getExpertise = () => getChoices(char, "expertise");
		char.comp.setChoice(getExpertise().find(it => it.label === "Expertise (Level 1)").key, ["stealth", "insight"]);
		expect(getExpertise().find(it => it.owner !== "class").from).toEqual(["acrobatics", "deception"]);
		char.comp.setChoice(getExpertise().find(it => it.owner !== "class").key, ["deception"]);
		expect(char.getDerived().skills.deception.profLevel).toBe(2);
	});

	it("Ignores optional replacement features", () => {
		const grants = getChar({cls: "Barbarian", level: 3}).getGrants();
		expect(grants.choices.some(it => it.label.startsWith("Primal Knowledge"))).toBe(true);
		expect(grants.effects.concat(grants.resources).some(it => it.source.name === "Totems")).toBe(false);
	});

	it("Offers alternatives which are single skills as one choice", () => {
		const char = getChar({cls: "Wizard", level: 2});
		char.doChoose(it => it.type === "skill", ["insight", "arcana"]);
		expect(getChoices(char, "expertise").map(it => [it.from, it.count])).toEqual([[["arcana"], 1]]);
		expect(getChoices(char, "set")).toEqual([]);
	});

	it("Offers further skills, and alternatives", () => {
		const bard = getChar({cls: "Bard", level: 3, subclass: "lore|xphb"});
		expect(getChoices(bard, "skill").map(it => it.count)).toEqual([3, 3]);

		const ranger = getChar({cls: "Ranger", level: 7, subclass: "gloom stalker|xphb"});
		const getSet = () => getChoices(ranger, "set").find(it => it.label.startsWith("Iron Mind"));
		expect(getSet().label).toBe("Iron Mind (Level 7): Saving Throws");
		ranger.comp.setChoice(getSet().key, ["0"]);
		expect(getValues(ranger, "save")).toContain("wis");
	});
});

describe("Defenses", () => {
	it("Grants those of class features, species, feats, and items, naming the source", () => {
		const {defenses, defenseSources} = getDerived({cls: "Sorcerer", level: 6, subclass: "aberrant|xphb"});
		expect(defenses.resist).toEqual(["psychic"]);
		expect(defenseSources.resist).toEqual({"psychic": ["Sorcerer: Psychic Defenses"]});
		expect(getDerived({cls: "Sorcerer", level: 5, subclass: "aberrant|xphb"}).defenses.resist).toEqual([]);

		const {defenseSources: defenseSourcesOther} = getDerived({cls: "Fighter", species: "Dwarf", feat: "infernal constitution|xge", items: getItems(["Brooch of Shielding", "XDMG"])});
		expect(defenseSourcesOther.resist).toEqual({"poison": ["Dwarf", "Infernal Constitution"], "cold": ["Infernal Constitution"], "force": ["Brooch of Shielding"]});
	});

	it("Offers choices", () => {
		const char = getChar({cls: "Druid", level: 10, subclass: "land|xphb"});
		char.doChoose(it => it.type === "resist", ["fire"]);
		const {defenses} = char.getDerived();
		expect([defenses.resist, defenses.immune]).toEqual([["fire"], ["poison"]]);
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

	it("Names feats, what granted them, and features", () => {
		const char = getChar({species: "Human"});
		char.doChoose(it => it.type === "feat", ["skilled|xphb"]);
		char.doChoose(it => it.type === "skillTool", ["stealth"]);
		expect(getSources(char, "stealth")).toEqual(["Skilled (Human)"]);
		expect(getChar({cls: "Rogue", level: 15}).getDerived().saves.wis.profSources).toEqual(["Rogue: Slippery Mind"]);
	});

	it("Includes the source in the breakdown", () => {
		const getLabel = char => char.getDerived().skills.religion.parts.at(-1).label;
		expect(getLabel(getChar({background: "Acolyte"}))).toBe("Proficiency (Acolyte)");
		expect(getLabel(getChar({background: "Acolyte", state: {proficiencyOverrides: {"skill:religion": 2}}}))).toBe("Expertise (set by hand)");
	});
});
