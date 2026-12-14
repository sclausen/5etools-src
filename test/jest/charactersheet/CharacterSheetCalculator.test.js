import {getCharacter, getFeatByUid, getItem, pLoadTestData} from "./charactersheet-test-util.js";

beforeAll(async () => pLoadTestData());

const SCORES = {str: 14, dex: 8, con: 13, int: 10, wis: 17, cha: 13};

const getModifiers = modifiers => modifiers
	.map((it, i) => ({id: `modifier-${i}`, entity: {mode: "bonus", note: "", isActive: true, ...it}}));

const getReference = ({state = {}, modifiers = [], ...rest} = {}) => {
	const char = getCharacter({
		cls: "Cleric",
		background: "Acolyte",
		species: "Dwarf",
		state: {abilityScores: SCORES, modifiers: getModifiers(modifiers), ...state},
		...rest,
	});
	char.doChoose(it => it.origin === "class" && it.type === "skill", ["medicine", "persuasion"]);
	return char;
};

const getReferenceDerived = opts => getReference(opts).getDerived();

const abilityScoresItems = {str: 12, dex: 16, con: 14, int: 12, wis: 16, cha: 16};

const getChar = ({state = {}, feat = null, ...rest}) => {
	const char = getCharacter({...rest, state: {abilityScores: abilityScoresItems, ...state}});
	if (feat) {
		char.comp.addCollectionItem("feats", {ref: {name: feat.split("|")[0], source: feat.split("|")[1]}});
		char.resolved.feats[char.comp.state.feats[0].id] = getFeatByUid(feat);
	}
	return char;
};
const getItems = (...names) => names.mergeMap((name, i) => ({[`i${i}`]: {ent: getItem(...[name].flat()), isAttuned: true}}));

describe("Speed", () => {
	it("Applies the strength requirement of armor", () => {
		expect(getChar({cls: "Fighter", items: getItems("Plate Armor")}).getDerived().speed.total).toBe(20);
		expect(getChar({cls: "Fighter", items: getItems("Plate Armor"), state: {abilityScores: {...abilityScoresItems, str: 15}}}).getDerived().speed.total).toBe(30);
	});

	it("Applies items", () => {
		expect(getChar({cls: "Fighter", items: getItems(["Winged Boots", "XDMG"])}).getDerived().speedsOther).toEqual(["Fly 30 ft."]);
		expect(getChar({cls: "Fighter", items: getItems(["Boots of Striding and Springing", "XDMG"])}).getDerived().speed.total).toBe(30);
	});
});

describe("Items", () => {
	it("Raises the maximum only where the item data says so", () => {
		const scores = {...abilityScoresItems, str: 20, wis: 20};
		expect(getChar({cls: "Fighter", state: {abilityScores: scores}, items: getItems(["Manual of Gainful Exercise", "XDMG"])}).getDerived().abilities.str.score.total).toBe(22);
		expect(getChar({cls: "Fighter", state: {abilityScores: scores}, items: getItems(["Book of Exalted Deeds", "XDMG"])}).getDerived().abilities.wis.score.total).toBe(20);
		expect(getChar({cls: "Fighter", state: {abilityScores: {...abilityScoresItems, wis: 17}}, items: getItems(["Book of Exalted Deeds", "XDMG"])}).getDerived().abilities.wis.score.total).toBe(19);
	});

	it("Applies ability scores of attuned items", () => {
		const items = getItems(["Amulet of Health", "XDMG"]);
		expect(getChar({cls: "Fighter", items}).getDerived().abilities.con.score.total).toBe(19);
		expect(getChar({cls: "Fighter", items, state: {abilityScores: {...abilityScoresItems, con: 20}}}).getDerived().abilities.con.score.total).toBe(20);
		expect(getChar({cls: "Fighter", items: {a: {ent: getItem("Amulet of Health", "XDMG"), isAttuned: false}}}).getDerived().abilities.con.score.total).toBe(14);
	});

	it("Applies item bonuses to checks and resistances", () => {
		const {skills, saves} = getChar({cls: "Fighter", items: getItems(["Stone of Good Luck", "XDMG"])}).getDerived();
		expect([skills.arcana.total, saves.int.total]).toEqual([2, 2]);
		expect(getChar({cls: "Fighter", items: getItems(["Brooch of Shielding", "XDMG"])}).getDerived().defenses.resist).toEqual(["force"]);
	});
});

describe("Senses", () => {
	it("Uses the highest range of the species and feats", () => {
		expect(getChar({cls: "Fighter", feat: "blind fighting|xphb"}).getDerived().senses).toEqual(["Blindsight 10 ft."]);
		const char = getChar({cls: "Fighter", feat: "blind fighting|xphb"});
		char.resolved.species = {...char.resolved.species, darkvision: 60, blindsight: 30};
		expect(char.getDerived().senses).toEqual(["Darkvision 60 ft.", "Blindsight 30 ft."]);
	});
});

describe("Base values", () => {
	it("Derives the reference character", () => {
		const derived = getReferenceDerived();
		expect(derived.level).toBe(1);
		expect(derived.proficiencyBonus).toBe(2);
		expect(derived.abilities.wis.mod).toBe(3);
		expect(derived.saves.wis.total).toBe(5);
		expect(derived.saves.cha.total).toBe(3);
		expect(derived.saves.str.total).toBe(2);
		expect(derived.skills.insight.total).toBe(5);
		expect(derived.skills.religion.total).toBe(2);
		expect(derived.skills.stealth.total).toBe(-1);
		expect(derived.passivePerception.total).toBe(13);
		expect(derived.initiative.total).toBe(-1);
		expect(derived.speed.total).toBe(30);
		expect(derived.hpMax.total).toBe(9 + 1);
		expect(derived.defenses.resist).toEqual(["poison"]);
		expect(derived.senses).toEqual(["Darkvision 120 ft."]);
	});

	it("Handles an empty character", () => {
		const derived = getCharacter().getDerived();
		expect(derived.level).toBe(0);
		expect(derived.abilities.str.score.total).toBe(10);
		expect(derived.speed.total).toBe(30);
		expect(derived.hpMax.total).toBe(0);
		expect(derived.ac.total).toBe(10);
		expect(derived.weapons).toEqual([]);
		expect(derived.spellcasting).toEqual([]);
		expect(derived.slots).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 0]);
	});

	it("Uses average hit points for further levels", () => {
		expect(getReferenceDerived({level: 3}).hpMax.total).toBe(9 + 6 + 6 + 3);
	});

	it("Clamps current hit points, also if the maximum is lowered", () => {
		expect(getReferenceDerived({state: {hpCurrent: 30}}).hpCurrent).toBe(10);
		expect(getReferenceDerived({state: {hpCurrent: -2}}).hpCurrent).toBe(0);
		expect(getReferenceDerived({state: {hpCurrent: 9}, modifiers: [{target: "hpMax", value: -5}]}).hpCurrent).toBe(5);
	});
});

describe("Modifiers", () => {
	it("Applies the highest set value, then active bonuses", () => {
		const {speed} = getReferenceDerived({modifiers: [
			{target: "speed", mode: "set", value: 20},
			{target: "speed", mode: "set", value: 40},
			{target: "speed", value: 10, note: "Longstrider"},
			{target: "speed", value: 99, isActive: false},
		]});
		expect([speed.base, speed.total, speed.isModified]).toEqual([30, 50, true]);
		expect(speed.modifiers.map(it => it.value)).toEqual([20, 40, 10]);
	});

	it("Propagates ability scores", () => {
		const derived = getReferenceDerived({modifiers: [{target: "ability:con", mode: "set", value: 19}]});
		expect(derived.abilities.con.score.isModified).toBe(true);
		expect(derived.hpMax.total).toBe(12 + 1);
		expect(derived.hpMax.isModified).toBe(false);
	});

	it("Applies group modifiers to each entry", () => {
		const derived = getReferenceDerived({modifiers: [{target: "save", value: 1}, {target: "skill:stealth", value: 5}]});
		expect(Parser.ABIL_ABVS.map(ab => derived.saves[ab].total)).toEqual([3, 0, 2, 1, 6, 4]);
		expect(derived.skills.stealth.total).toBe(4);
		expect(derived.skills.acrobatics.total).toBe(-1);
		expect(getReferenceDerived({modifiers: [{target: "skill:perception", value: 5}]}).passivePerception.total).toBe(18);
	});

	it("Overrides proficiency", () => {
		const derived = getReferenceDerived({state: {proficiencyOverrides: {"skill:stealth": 2, "skill:insight": 0}}});
		expect(derived.skills.stealth).toMatchObject({total: 3, profLevel: 2, isProfOverridden: true});
		expect(derived.skills.insight).toMatchObject({total: 3, profLevel: 0, isProfOverridden: true});
		expect(derived.skills.medicine).toMatchObject({total: 5, profLevel: 1, isProfOverridden: false});
	});
});

describe("Armor", () => {
	const getAc = opts => getReferenceDerived(opts).ac.total;

	it("Uses equipped armor and a shield", () => {
		expect(getAc({items: {a: {ent: getItem("Chain Shirt")}, b: {ent: getItem("Shield")}}})).toBe(14);
		expect(getAc({items: {a: {ent: getItem("Chain Shirt"), isEquipped: false}}})).toBe(9);
	});

	it("Limits dexterity for medium armor, and ignores it for heavy armor", () => {
		expect(getAc({state: {abilityScores: {...SCORES, dex: 18}}, items: {a: {ent: getItem("Chain Shirt")}}})).toBe(15);
		expect(getAc({state: {abilityScores: {...SCORES, dex: 18}}, items: {a: {ent: getItem("Leather Armor")}}})).toBe(15);
		expect(getAc({items: {a: {ent: getItem("Chain Mail")}}})).toBe(16);
	});

	it("Uses the unarmored formula only without armor", () => {
		expect(getAc({state: {acFormula: "dexWis"}})).toBe(12);
		expect(getAc({state: {acFormula: "dexWis"}, items: {a: {ent: getItem("Shield")}}})).toBe(14);
		expect(getAc({state: {acFormula: "dexWis"}, items: {a: {ent: getItem("Chain Mail")}}})).toBe(16);
	});

	it("Applies magic armor and item bonuses only if attuned", () => {
		const ent = {...getItem("Chain Mail"), reqAttune: true, bonusAc: "+1"};
		expect(getAc({items: {a: {ent}}})).toBe(16);
		expect(getAc({items: {a: {ent, isAttuned: true}}})).toBe(17);

		const cloak = getItem("Cloak of Protection", "XDMG");
		expect(getAc({items: {a: {ent: cloak}}})).toBe(9);
		const derived = getReferenceDerived({items: {a: {ent: cloak, isAttuned: true}}});
		expect(derived.ac.total).toBe(10);
		expect(derived.saves.str.total).toBe(3);
		expect(derived.attunement).toEqual({current: 1, max: 3});
	});
});

describe("Weapons", () => {
	it("Derives the mace", () => {
		const [weapon] = getReferenceDerived({items: {a: {ent: getItem("Mace")}}}).weapons;
		expect(weapon).toMatchObject({id: "a", name: "Mace", damageDice: "1d6", damageType: "B", mastery: "Sap", isMasteryActive: false, range: "5 ft."});
		expect(weapon.attack.total).toBe(4);
		expect(weapon.damage.total).toBe(2);
	});

	it("Uses the better ability for finesse weapons, and dexterity for ranged weapons", () => {
		const derived = getReferenceDerived({
			state: {abilityScores: {...SCORES, dex: 18}},
			items: {a: {ent: getItem("Dagger")}, b: {ent: getItem("Light Crossbow")}, c: {ent: getItem("Mace")}},
		});
		expect(derived.weapons.map(it => it.damage.total)).toEqual([4, 4, 2]);
		expect(derived.weapons.map(it => it.range)).toEqual(["20/60 ft.", "80/320 ft.", "5 ft."]);
		expect(getReferenceDerived({state: {abilityScores: {...SCORES, str: 18}}, items: {a: {ent: getItem("Dart")}}}).weapons[0].damage.total).toBe(4);
	});

	it("Evaluates filtered weapon proficiencies, and overrides", () => {
		const derived = getCharacter({cls: "Rogue", items: {a: {ent: getItem("Shortsword")}, b: {ent: getItem("Longsword")}}}).getDerived();
		expect(derived.weapons.map(it => it.attack.total)).toEqual([2, 0]);
		const derivedOverridden = getReferenceDerived({state: {proficiencyOverrides: {"weapon:a": 1}}, items: {a: {ent: getItem("Longsword")}}});
		expect(derivedOverridden.weapons[0].attack.total).toBe(4);
	});

	it("Applies modifiers to one or all weapons, and magic weapon bonuses", () => {
		const derived = getReferenceDerived({
			modifiers: [{target: "weaponAttack:a", value: 1}, {target: "weaponDamage", value: 2}],
			items: {a: {ent: getItem("Mace")}, b: {ent: getItem("Mace")}},
		});
		expect(derived.weapons.map(it => [it.attack.total, it.damage.total])).toEqual([[5, 4], [4, 4]]);
		const [weapon] = getReferenceDerived({items: {a: {ent: getItem("+1 Mace", "XDMG")}}}).weapons;
		expect([weapon.attack.total, weapon.damage.total, weapon.mastery]).toEqual([5, 3, "Sap"]);
	});

	it("Marks chosen masteries", () => {
		const char = getCharacter({cls: "Fighter", items: {a: {ent: getItem("Longsword")}, b: {ent: getItem("Mace")}}});
		char.doChoose(it => it.type === "mastery", ["longsword|xphb"]);
		expect(char.getDerived().weapons.map(it => it.isMasteryActive)).toEqual([true, false]);
	});

	it("Tolerates missing and custom items", () => {
		const derived = getReferenceDerived({items: {a: {ent: null, name: "Odd Blade", quantity: 3}}});
		expect(derived.weapons).toEqual([]);
		expect(derived.weight.carried).toBe(0);
	});
});

describe("Spellcasting", () => {
	it("Derives class spellcasting", () => {
		const derived = getReferenceDerived();
		expect(derived.spellcasting.map(it => [it.sourceKey, it.ability, it.dc.total, it.attack.total])).toEqual([["class", "wis", 13, 5]]);
		expect(derived.slots).toEqual([2, 0, 0, 0, 0, 0, 0, 0, 0]);
		expect(derived.pactSlots).toBe(null);
		expect(derived.casters).toEqual([expect.objectContaining({origin: "class", ability: "wis", cantrips: 3, prepared: 4, maxSpellLevel: 1, spellListName: "Cleric"})]);

		const derivedModified = getReferenceDerived({modifiers: [{target: "spellDc:class", value: 1}, {target: "spellAttack", value: 2}]});
		expect([derivedModified.spellcasting[0].dc.total, derivedModified.spellcasting[0].attack.total]).toEqual([14, 7]);
	});

	it("Derives pact magic", () => {
		const derived = getCharacter({cls: "Warlock"}).getDerived();
		expect(derived.pactSlots).toEqual({count: 1, level: 1});
		expect(derived.slots).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 0]);
	});

	it("Derives feat spellcasting separately", () => {
		const char = getReference();
		char.doChoose(it => it.filterExpression === "level=0|class=Cleric", ["light|xphb"]);
		char.doChoose(it => it.type === "ability", ["int"]);
		const spellcasting = char.getDerived().spellcasting;
		expect(spellcasting.map(it => [it.name, it.dc.total])).toEqual([["Cleric", 13], ["Magic Initiate; Cleric", 10]]);
	});
});

describe("Weight", () => {
	it("Multiplies by quantity", () => {
		const {weight} = getReferenceDerived({items: {a: {ent: getItem("Rations"), quantity: 7}, b: {ent: getItem("Mace")}}});
		expect(weight).toEqual({carried: 18, max: 210});
	});
});

describe("Levels", () => {
	const getLevels = obj => Object.entries(obj).flatMap(([name, count]) => [...new Array(count)].map(() => name));

	it("Uses the hit die of each class", () => {
		const derived = getCharacter({levels: getLevels({Fighter: 2, Wizard: 1}), state: {abilityScores: SCORES}}).getDerived();
		expect(derived.hpMax.total).toBe((10 + 1) + (6 + 1) + (4 + 1));
		expect(derived.hitDice).toEqual([
			{classHash: "fighter_xphb", name: "Fighter", faces: 10, total: 2, spent: 0, remaining: 2},
			{classHash: "wizard_xphb", name: "Wizard", faces: 6, total: 1, spent: 0, remaining: 1},
		]);
		expect(getCharacter({levels: getLevels({Fighter: 4, Wizard: 1})}).getDerived().proficiencyBonus).toBe(3);
	});

	const getWithFeats = ({level, uids, ability, scores, set = "0"}) => {
		const char = getCharacter({cls: "Cleric", level, state: {abilityScores: scores}});
		char.getGrants().choices
			.filter(it => it.type === "feat")
			.forEach(({key}, i) => uids[i] && char.comp.setChoice(key, [uids[i]]));
		char.getGrants().choices.filter(it => it.type === "set").forEach(({key}) => char.comp.setChoice(key, [set]));
		char.getGrants().choices.filter(it => it.type === "abilityScore").forEach(({key}) => char.comp.setChoice(key, [ability]));
		return char.getDerived();
	};

	it("Applies ability score increases to every level", () => {
		const derived = getWithFeats({level: 4, uids: ["ability score improvement|xphb"], ability: "con", scores: SCORES});
		expect(derived.abilities.con.score).toMatchObject({base: 15, total: 15, isModified: false});
		expect(derived.abilities.con.score.parts).toContainEqual({label: "Ability Score Improvement", value: 2});
		expect(derived.hpMax.total).toBe(10 + 3 * 7);
	});

	it("Caps ability score increases, applying those with a lower maximum first", () => {
		const uids = ["ability score improvement|xphb"];
		expect(getWithFeats({level: 4, uids, ability: "wis", scores: {...SCORES, wis: 19}}).abilities.wis.score.total).toBe(20);
		expect(getWithFeats({level: 4, uids, ability: "wis", scores: {...SCORES, wis: 22}}).abilities.wis.score.total).toBe(22);

		const char = getCharacter({cls: "Cleric", level: 19, state: {abilityScores: {...SCORES, wis: 17}}});
		const feats = char.getGrants().choices.filter(it => it.type === "feat");
		const asis = feats.filter(it => it.categories.includes("G")).slice(0, 2);
		asis.forEach(({key}) => char.comp.setChoice(key, ["ability score improvement|xphb"]));
		char.comp.setChoice(feats.find(it => it.categories.includes("EB")).key, ["boon of fate|xphb"]);
		char.getGrants().choices.filter(it => it.type === "set").forEach(({key}) => char.comp.setChoice(key, ["0"]));
		char.getGrants().choices.filter(it => it.type === "abilityScore").forEach(({key}) => char.comp.setChoice(key, ["wis"]));
		expect(char.getDerived().abilities.wis.score.total).toBe(21);
	});

	it("Does not treat subclasses without spellcasting as casters", () => {
		const char = getCharacter({cls: "Fighter", level: 3});
		char.doChoose(it => it.type === "subclass", ["arcane archer|au"]);
		expect(char.getDerived().casters).toEqual([]);
	});

	const getSlots = derived => derived.slots.filter(Boolean);

	it.each([
		["the example of the rulebook", {Ranger: 4, Sorcerer: 3}, [4, 3, 2]],
		["a half caster rounded up", {Paladin: 1, Cleric: 1}, [3]],
	])("Derives slots of %s", (_, levels, expected) => {
		expect(getSlots(getCharacter({levels: getLevels(levels)}).getDerived())).toEqual(expected);
	});

	it("Reads the slots of several casters from the table of the book", () => {
		const char = getCharacter({levels: ["Cleric", "Wizard"]});
		expect(char.getDerived().slots).toEqual([3, 0, 0, 0, 0, 0, 0, 0, 0]);
		char.resolved.tableSlots = {rows: [["1", "2"], ["2", "9", "8", "\u2014"]]};
		expect(char.getDerived().slots.slice(0, 3)).toEqual([9, 8, 0]);
	});

	it("Uses the slots of the first caster if the table is missing", () => {
		const char = getCharacter({levels: ["Cleric", "Wizard"]});
		char.resolved.tableSlots = null;
		expect(char.getDerived().slots).toEqual([2, 0, 0, 0, 0, 0, 0, 0, 0]);
	});

	it("Derives third caster slots, rounding down when combined", () => {
		const char = getCharacter({levels: getLevels({Fighter: 7})});
		expect(getSlots(char.getDerived())).toEqual([]);
		char.doChoose(it => it.type === "subclass", ["eldritch knight|xphb"]);
		const derived = char.getDerived();
		expect(getSlots(derived)).toEqual([4, 2]);
		expect(derived.casters).toEqual([expect.objectContaining({origin: "class", ability: "int", cantrips: 2, prepared: 5, maxSpellLevel: 2, spellListName: "Wizard"})]);
		expect(derived.spellcasting.map(it => [it.sourceKey, it.name, it.ability])).toEqual([["class", "Fighter", "int"]]);

		const charMulti = getCharacter({levels: getLevels({Wizard: 3, Fighter: 7})});
		charMulti.doChoose(it => it.type === "subclass" && it.owner === "class:fighter_xphb", ["eldritch knight|xphb"]);
		expect(getSlots(charMulti.getDerived())).toEqual([4, 3, 2]);
	});

	it("Keeps pact magic apart", () => {
		const derived = getCharacter({levels: getLevels({Warlock: 5, Cleric: 3})}).getDerived();
		expect(derived.pactSlots).toEqual({count: 2, level: 3});
		expect(getSlots(derived)).toEqual([4, 2]);
		expect(derived.casters.map(it => [it.name, it.prepared, it.maxSpellLevel])).toEqual([["Warlock", 6, 3], ["Cleric", 6, 2]]);
	});
});

describe("Unarmed strikes", () => {
	const getUnarmed = opts => {
		const {unarmedStrike: {attack, damage, damageDice}} = getCharacter(opts).getDerived();
		return [attack.total, damageDice, damage.total];
	};
	const abilityScores = {...SCORES, str: 14, dex: 16};

	it("Uses Strength and a flat 1 by default", () => {
		expect(getUnarmed({cls: "Fighter", state: {abilityScores}})).toEqual([4, null, 3]);
		expect(getUnarmed({cls: "Fighter", state: {abilityScores: {...abilityScores, str: 6}}})).toEqual([0, null, -1]);
		expect(getUnarmed({state: {abilityScores}})).toEqual([4, null, 3]);
		const modifiers = getModifiers([{target: "weaponAttack:unarmed", value: 1}, {target: "weaponDamage", value: 2}]);
		expect(getUnarmed({cls: "Fighter", state: {abilityScores, modifiers}})).toEqual([5, null, 5]);
	});

	it("Uses the martial arts die and Dexterity of a monk", () => {
		expect(getUnarmed({cls: "Monk", state: {abilityScores}})).toEqual([5, "1d6", 3]);
		expect(getUnarmed({cls: "Monk", level: 5, state: {abilityScores}})).toEqual([6, "1d8", 3]);
	});

	it("Can switch martial arts off", () => {
		const char = getCharacter({cls: "Monk", state: {abilityScores}, items: {a: {ent: getItem("Dagger")}}});
		const {effectId, label, text} = char.getDerived().unarmedStrike.damage.parts.at(-1);
		expect([label, text]).toEqual(["Martial Arts", "1d6"]);
		char.comp.setObjectValue("effectsDisabled", effectId, true);
		const {unarmedStrike, weapons} = char.getDerived();
		expect([unarmedStrike.attack.total, unarmedStrike.damageDice, weapons[0].damageDice]).toEqual([4, null, "1d4"]);
		expect(unarmedStrike.damage.partsDisabled).toEqual([expect.objectContaining({effectId, text: "1d6"})]);
	});

	it("Does not guess which items improve it", () => {
		const items = {a: {ent: getItem("+1 Wraps of Unarmed Power", "XDMG"), isAttuned: true}};
		expect(getUnarmed({cls: "Fighter", state: {abilityScores}, items})).toEqual([4, null, 3]);
	});

	it("Lists martial arts only where it replaces the die", () => {
		const items = {a: {ent: getItem("Greatclub")}, b: {ent: getItem("Club")}};
		const {weapons} = getCharacter({cls: "Monk", state: {abilityScores}, items}).getDerived();
		expect(weapons.map(it => [it.damageDice, it.damage.parts.some(part => part.label === "Martial Arts")])).toEqual([["1d8", false], ["1d6", true]]);
	});

	it("Applies martial arts to monk weapons only", () => {
		const items = {a: {ent: getItem("Dagger")}, b: {ent: getItem("Mace")}, c: {ent: getItem("Longsword")}, d: {ent: getItem("Spear")}};
		const {weapons} = getCharacter({cls: "Monk", level: 5, state: {abilityScores}, items}).getDerived();
		expect(weapons.map(it => [it.id, it.damageDice, it.damageDiceVersatile, it.damage.total])).toEqual([
			["a", "1d8", null, 3],
			["b", "1d8", null, 3],
			["c", "1d8", "1d10", 2],
			["d", "1d8", null, 3],
		]);
	});
});

describe("Class resources", () => {
	const getMetas = derived => derived.resources.map(it => [it.name, it.max, it.rechargeShort, it.isRechargeLong]);
	const getResources = opts => getMetas(getCharacter(opts).getDerived());

	it.each([
		["Monk", 5, [["Focus Points", 5, "all", true]]],
		["Barbarian", 3, [["Rages", 3, null, false]]],
		["Paladin", 3, [["Channel Divinity", 2, 1, true], ["Lay on Hands", 15, null, false]]],
		["Fighter", 17, [["Second Wind", 4, null, false], ["Action Surge", 2, null, false], ["Indomitable", 3, null, false]]],
		["Ranger", 6, [["Favored Enemy", 3, null, true]]],
	])("Derives those of a %s of level %i", (cls, level, expected) => {
		expect(getResources({cls, level})).toEqual(expected);
	});

	it("Derives pools of a subclass, without the features which spend them", () => {
		const psiWarrior = getCharacter({cls: "Fighter", level: 5});
		psiWarrior.doChoose(it => it.type === "subclass", ["psi warrior|xphb"]);
		expect(getMetas(psiWarrior.getDerived()).filter(([name]) => !["Second Wind", "Action Surge"].includes(name))).toEqual([["Psionic Energy Die (d8)", 6, null, true]]);

		const battleMaster = getCharacter({cls: "Fighter", level: 7});
		battleMaster.doChoose(it => it.type === "subclass", ["battle master|xphb"]);
		expect(battleMaster.getDerived().resources.find(it => it.name.startsWith("Superiority"))).toMatchObject({name: "Superiority Die (d8)", max: 5, rechargeShort: "all"});
	});

	it("Derives those of feats and species, naming the source", () => {
		const char = getCharacter({cls: "Fighter", level: 5, species: "Dragonborn (Black)"});
		const breath = char.getDerived().resources.find(it => it.name === "Breath Weapon");
		expect(breath).toMatchObject({max: 3, className: null, source: {name: "Breath Weapon"}});
		expect(breath.source.ref.page).toBe("races.html");
	});

	it("Uses the level of each class, and tracks uses", () => {
		const [focus] = getCharacter({levels: ["Monk", "Monk", "Wizard"], state: {classResourcesSpent: {"monk_xphb:Focus Points": 9}}}).getDerived().resources;
		expect(focus).toMatchObject({key: "monk_xphb:Focus Points", max: 2, spent: 2});
		const [layOnHands] = getCharacter({levels: ["Paladin", "Paladin", "Fighter"]}).getDerived().resources.filter(it => it.name === "Lay on Hands");
		expect(layOnHands.max).toBe(10);
	});
});
