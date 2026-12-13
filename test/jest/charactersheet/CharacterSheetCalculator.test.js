import {getCharacter, getItem, pLoadTestData} from "./charactersheet-test-util.js";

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
		expect(derived.hpMax.total).toBe(9);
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
		expect(getReferenceDerived({level: 3}).hpMax.total).toBe(9 + 6 + 6);
	});

	it.each([[null, 9], [4, 4], [30, 9], [-2, 0]])("Clamps current hit points %p to %p", (hpCurrent, expected) => {
		expect(getReferenceDerived({state: {hpCurrent}}).hpCurrent).toBe(expected);
	});

	it("Clamps current hit points if the maximum is lowered", () => {
		expect(getReferenceDerived({state: {hpCurrent: 9}, modifiers: [{target: "hpMax", value: -4}]}).hpCurrent).toBe(5);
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

	it("Allows a set value to be lower than the base value", () => {
		expect(getReferenceDerived({modifiers: [{target: "speed", mode: "set", value: 0}]}).speed.total).toBe(0);
	});

	it("Propagates ability scores", () => {
		const derived = getReferenceDerived({modifiers: [{target: "ability:con", mode: "set", value: 19}]});
		expect(derived.abilities.con.score.isModified).toBe(true);
		expect(derived.hpMax.total).toBe(12);
		expect(derived.hpMax.isModified).toBe(false);
	});

	it("Applies group modifiers to each entry", () => {
		const derived = getReferenceDerived({modifiers: [{target: "save", value: 1}, {target: "skill:stealth", value: 5}]});
		expect(Parser.ABIL_ABVS.map(ab => derived.saves[ab].total)).toEqual([3, 0, 2, 1, 6, 4]);
		expect(derived.skills.stealth.total).toBe(4);
		expect(derived.skills.acrobatics.total).toBe(-1);
	});

	it("Includes perception modifiers in passive perception", () => {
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

	it("Uses medium armor and a shield", () => {
		expect(getAc({items: {a: {ent: getItem("Chain Shirt")}, b: {ent: getItem("Shield")}}})).toBe(14);
	});

	it("Ignores unequipped armor", () => {
		expect(getAc({items: {a: {ent: getItem("Chain Shirt"), isEquipped: false}}})).toBe(9);
	});

	it("Limits dexterity for medium armor", () => {
		expect(getAc({state: {abilityScores: {...SCORES, dex: 18}}, items: {a: {ent: getItem("Chain Shirt")}}})).toBe(15);
		expect(getAc({state: {abilityScores: {...SCORES, dex: 18}}, items: {a: {ent: getItem("Leather Armor")}}})).toBe(15);
	});

	it("Ignores dexterity for heavy armor", () => {
		expect(getAc({items: {a: {ent: getItem("Chain Mail")}}})).toBe(16);
	});

	it("Uses the unarmored formula only without armor", () => {
		expect(getAc({state: {acFormula: "dexWis"}})).toBe(12);
		expect(getAc({state: {acFormula: "dexWis"}, items: {a: {ent: getItem("Shield")}}})).toBe(14);
		expect(getAc({state: {acFormula: "dexWis"}, items: {a: {ent: getItem("Chain Mail")}}})).toBe(16);
	});

	it("Uses the base armor class of unattuned magic armor", () => {
		const ent = {...getItem("Chain Mail"), reqAttune: true, bonusAc: "+1"};
		expect(getAc({items: {a: {ent}}})).toBe(16);
		expect(getAc({items: {a: {ent, isAttuned: true}}})).toBe(17);
	});

	it("Applies item bonuses only if attuned", () => {
		const ent = getItem("Cloak of Protection", "XDMG");
		expect(getAc({items: {a: {ent}}})).toBe(9);
		const derived = getReferenceDerived({items: {a: {ent, isAttuned: true}}});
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
	});

	it("Uses the better ability for ranged finesse weapons", () => {
		const derived = getReferenceDerived({state: {abilityScores: {...SCORES, str: 18}}, items: {a: {ent: getItem("Dart")}}});
		expect(derived.weapons[0].damage.total).toBe(4);
	});

	it("Evaluates filtered weapon proficiencies", () => {
		const derived = getCharacter({cls: "Rogue", items: {a: {ent: getItem("Shortsword")}, b: {ent: getItem("Longsword")}}}).getDerived();
		expect(derived.weapons.map(it => it.attack.total)).toEqual([2, 0]);
	});

	it("Allows overriding weapon proficiency", () => {
		const derived = getReferenceDerived({state: {proficiencyOverrides: {"weapon:a": 1}}, items: {a: {ent: getItem("Longsword")}}});
		expect(derived.weapons[0].attack.total).toBe(4);
	});

	it("Applies modifiers to one or all weapons", () => {
		const derived = getReferenceDerived({
			modifiers: [{target: "weaponAttack:a", value: 1}, {target: "weaponDamage", value: 2}],
			items: {a: {ent: getItem("Mace")}, b: {ent: getItem("Mace")}},
		});
		expect(derived.weapons.map(it => [it.attack.total, it.damage.total])).toEqual([[5, 4], [4, 4]]);
	});

	it("Applies magic weapon bonuses", () => {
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
		expect([derived.cntCantrips, derived.cntPrepared]).toEqual([3, 4]);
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

	it("Applies modifiers per source", () => {
		const derived = getReferenceDerived({modifiers: [{target: "spellDc:class", value: 1}, {target: "spellAttack", value: 2}]});
		expect([derived.spellcasting[0].dc.total, derived.spellcasting[0].attack.total]).toEqual([14, 7]);
	});

	it("Has no spellcasting for a fighter", () => {
		const derived = getCharacter({cls: "Fighter"}).getDerived();
		expect(derived.spellcasting).toEqual([]);
		expect(derived.cntPrepared).toBe(null);
	});
});

describe("Weight", () => {
	it("Multiplies by quantity", () => {
		const {weight} = getReferenceDerived({items: {a: {ent: getItem("Rations"), quantity: 7}, b: {ent: getItem("Mace")}}});
		expect(weight).toEqual({carried: 18, max: 210});
	});
});
