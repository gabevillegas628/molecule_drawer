// The built-in compounds. `sk` is the reference structure (SMILES, charges as near pH 7), `open` the
// open-chain one where the ring is the reference. test/library.mjs checks every Fischer, Haworth and
// nucleotide drawing against it, stereochemistry included.
import { keyOf } from './chem.js'

export const LIBRARY = []
let group = ''
const add = (name, spec, also = '') => LIBRARY.push({ name, group, also: also.split(',').map(s => s.trim()).filter(Boolean), ...spec })
const P = '^2-'

group = 'Glycolysis'
add('Glucose', { sk: 'OC[C@H]1O[C@H](O)[C@H](O)[C@@H](O)[C@@H]1O', open: 'O=C[C@H](O)[C@@H](O)[C@H](O)[C@H](O)CO', hw: 'p -OH -OH +OH -OH +CH2OH', fi: 'CHO|H*OH|HO*H|H*OH|H*OH|CH2OH' }, 'α-D-glucose, alpha-D-glucose, D-glucose, glc, dextrose')
add('Glucose 6-phosphate', { sk: '[O-]P([O-])(=O)OC[C@H]1O[C@H](O)[C@H](O)[C@@H](O)[C@@H]1O', open: 'O=C[C@H](O)[C@@H](O)[C@H](O)[C@H](O)COP([O-])([O-])=O', hw: `p -OH -OH +OH -OH +CH2OPO3${P}`, fi: `CHO|H*OH|HO*H|H*OH|H*OH|CH2OPO3${P}` }, 'G6P')
add('Fructose 6-phosphate', { sk: '[O-]P([O-])(=O)OC[C@H]1O[C@](O)(CO)[C@@H](O)[C@@H]1O', open: 'OCC(=O)[C@@H](O)[C@H](O)[C@H](O)COP([O-])([O-])=O', hw: `f +OH/-CH2OH +OH -OH +CH2OPO3${P}`, fi: `CH2OH|C=O|HO*H|H*OH|H*OH|CH2OPO3${P}` }, 'F6P')
add('Fructose 1,6-bisphosphate', { sk: '[O-]P([O-])(=O)OC[C@H]1O[C@](O)(COP([O-])([O-])=O)[C@@H](O)[C@@H]1O', open: '[O-]P([O-])(=O)OCC(=O)[C@@H](O)[C@H](O)[C@H](O)COP([O-])([O-])=O', hw: `f +OH/-CH2OPO3${P} +OH -OH +CH2OPO3${P}`, fi: `CH2OPO3${P}|C=O|HO*H|H*OH|H*OH|CH2OPO3${P}` }, 'F1,6BP, FBP, F16BP, F-1,6-BP')
add('Fructose 2,6-bisphosphate', { sk: '[O-]P([O-])(=O)OC[C@H]1O[C@](OP([O-])([O-])=O)(CO)[C@@H](O)[C@@H]1O', hw: `f +OPO3${P}/-CH2OH +OH -OH +CH2OPO3${P}` }, 'F2,6BP, F26BP')
add('Dihydroxyacetone phosphate', { sk: 'OCC(=O)COP([O-])([O-])=O', fi: `CH2OH|C=O|CH2OPO3${P}` }, 'DHAP')
add('Glyceraldehyde 3-phosphate', { sk: 'O=C[C@H](O)COP([O-])([O-])=O', fi: `CHO|H*OH|CH2OPO3${P}` }, 'GAP, G3P, GADP, PGAL')
add('1,3-Bisphosphoglycerate', { sk: '[O-]P([O-])(=O)OC[C@@H](O)C(=O)OP([O-])([O-])=O', fi: `Y=O,OPO3${P}|H*OH|CH2OPO3${P}` }, '1,3-BPG, 1,3BPG')
add('3-Phosphoglycerate', { sk: 'O[C@H](COP([O-])([O-])=O)C([O-])=O', fi: `COO-|H*OH|CH2OPO3${P}` }, '3PG, 3-PG')
add('2-Phosphoglycerate', { sk: 'OC[C@@H](OP([O-])([O-])=O)C([O-])=O', fi: `COO-|H*OPO3${P}|CH2OH` }, '2PG, 2-PG')
add('2,3-Bisphosphoglycerate', { sk: '[O-]P([O-])(=O)OC[C@@H](OP([O-])([O-])=O)C([O-])=O', fi: `COO-|H*OPO3${P}|CH2OPO3${P}` }, '2,3-BPG, 2,3BPG, DPG')
add('Phosphoenolpyruvate', { sk: 'C=C(OP([O-])([O-])=O)C([O-])=O', fi: `COO-|C-OPO3${P}|=CH2` }, 'PEP')
add('Pyruvate', { sk: 'CC(=O)C([O-])=O', fi: 'COO-|C=O|CH3' }, 'pyr')
add('Lactate', { sk: 'C[C@H](O)C([O-])=O', fi: 'COO-|HO*H|CH3' }, 'L-lactate')
add('Acetaldehyde', { sk: 'CC=O', fi: 'CHO|CH3' })
add('Ethanol', { sk: 'CCO', fi: 'CH2OH|CH3' })

group = 'TCA cycle'
add('Acetyl-CoA', { sk: 'CC(=O)[U]', stands: { U: 'S-CoA' }, fi: 'CH3|C=O|S-CoA' }, 'acetyl CoA, AcCoA')
add('Citrate', { sk: 'OC(CC([O-])=O)(CC([O-])=O)C([O-])=O', fi: 'COO-|CH2|HO*COO-|CH2|COO-' })
add('cis-Aconitate', { sk: '[O-]C(=O)C/C(=C/C([O-])=O)C([O-])=O' }, 'aconitate')
add('Isocitrate', { sk: 'O[C@H]([C@H](CC([O-])=O)C([O-])=O)C([O-])=O', fi: 'COO-|CH2|H*COO-|HO*H|COO-' }, 'D-isocitrate')
add('α-Ketoglutarate', { sk: '[O-]C(=O)CCC(=O)C([O-])=O', fi: 'COO-|CH2|CH2|C=O|COO-' }, 'alpha-ketoglutarate, a-ketoglutarate, 2-oxoglutarate, aKG, α-KG')
add('Succinyl-CoA', { sk: '[O-]C(=O)CCC(=O)[U]', stands: { U: 'S-CoA' }, fi: 'COO-|CH2|CH2|C=O|S-CoA' }, 'succinyl CoA')
add('Succinate', { sk: '[O-]C(=O)CCC([O-])=O', fi: 'COO-|CH2|CH2|COO-' })
add('Fumarate', { sk: '[O-]C(=O)/C=C/C([O-])=O' })
add('Malate', { sk: 'O[C@@H](CC([O-])=O)C([O-])=O', fi: 'COO-|HO*H|CH2|COO-' }, 'L-malate')
add('Oxaloacetate', { sk: '[O-]C(=O)CC(=O)C([O-])=O', fi: 'COO-|C=O|CH2|COO-' }, 'OAA')

group = 'Pentose phosphate pathway'
add('6-Phosphogluconolactone', { sk: '[O-]P([O-])(=O)OC[C@H]1OC(=O)[C@H](O)[C@@H](O)[C@@H]1O', hw: `p =O -OH +OH -OH +CH2OPO3${P}` }, '6-phosphoglucono-δ-lactone, 6PGL')
add('6-Phosphogluconate', { sk: '[O-]P([O-])(=O)OC[C@@H](O)[C@@H](O)[C@H](O)[C@@H](O)C([O-])=O', fi: `COO-|H*OH|HO*H|H*OH|H*OH|CH2OPO3${P}` }, '6PG')
add('Ribulose 5-phosphate', { sk: 'OCC(=O)[C@H](O)[C@H](O)COP([O-])([O-])=O', fi: `CH2OH|C=O|H*OH|H*OH|CH2OPO3${P}` }, 'Ru5P')
add('Ribose 5-phosphate', { sk: '[O-]P([O-])(=O)OC[C@H]1O[C@H](O)[C@H](O)[C@@H]1O', open: 'O=C[C@H](O)[C@H](O)[C@H](O)COP([O-])([O-])=O', hw: `f -OH -OH -OH +CH2OPO3${P}`, fi: `CHO|H*OH|H*OH|H*OH|CH2OPO3${P}` }, 'R5P')
add('Xylulose 5-phosphate', { sk: 'OCC(=O)[C@@H](O)[C@H](O)COP([O-])([O-])=O', fi: `CH2OH|C=O|HO*H|H*OH|CH2OPO3${P}` }, 'Xu5P, X5P')
add('Sedoheptulose 7-phosphate', { sk: 'OCC(=O)[C@@H](O)[C@H](O)[C@H](O)[C@H](O)COP([O-])([O-])=O', fi: `CH2OH|C=O|HO*H|H*OH|H*OH|H*OH|CH2OPO3${P}` }, 'S7P')
add('Erythrose 4-phosphate', { sk: 'O=C[C@H](O)[C@H](O)COP([O-])([O-])=O', fi: `CHO|H*OH|H*OH|CH2OPO3${P}` }, 'E4P')

group = 'Sugars and glycogen'
add('β-D-Glucose', { sk: 'OC[C@H]1O[C@@H](O)[C@H](O)[C@@H](O)[C@@H]1O', open: 'O=C[C@H](O)[C@@H](O)[C@H](O)[C@H](O)CO', hw: 'p +OH -OH +OH -OH +CH2OH' }, 'beta-D-glucose, b-glucose')
add('Glucose 1-phosphate', { sk: 'OC[C@H]1O[C@H](OP([O-])([O-])=O)[C@H](O)[C@@H](O)[C@@H]1O', hw: `p -OPO3${P} -OH +OH -OH +CH2OH` }, 'G1P')
add('Fructose', { sk: 'OC[C@H]1O[C@](O)(CO)[C@@H](O)[C@@H]1O', open: 'OCC(=O)[C@@H](O)[C@H](O)[C@H](O)CO', hw: 'f +OH/-CH2OH +OH -OH +CH2OH', fi: 'CH2OH|C=O|HO*H|H*OH|H*OH|CH2OH' }, 'D-fructose, β-D-fructose, fru')
add('Galactose', { sk: 'OC[C@H]1O[C@H](O)[C@H](O)[C@@H](O)[C@H]1O', open: 'O=C[C@H](O)[C@@H](O)[C@@H](O)[C@H](O)CO', hw: 'p -OH -OH +OH +OH +CH2OH', fi: 'CHO|H*OH|HO*H|HO*H|H*OH|CH2OH' }, 'D-galactose, gal')
add('Mannose', { sk: 'OC[C@H]1O[C@H](O)[C@@H](O)[C@@H](O)[C@@H]1O', open: 'O=C[C@@H](O)[C@@H](O)[C@H](O)[C@H](O)CO', hw: 'p -OH +OH +OH -OH +CH2OH', fi: 'CHO|HO*H|HO*H|H*OH|H*OH|CH2OH' }, 'D-mannose, man')
add('Ribose', { sk: 'OC[C@H]1O[C@@H](O)[C@H](O)[C@@H]1O', open: 'O=C[C@H](O)[C@H](O)[C@H](O)CO', hw: 'f +OH -OH -OH +CH2OH', fi: 'CHO|H*OH|H*OH|H*OH|CH2OH' }, 'D-ribose, β-D-ribose')
add('Deoxyribose', { sk: 'OC[C@H]1O[C@@H](O)C[C@@H]1O', open: 'O=CC[C@H](O)[C@H](O)CO', hw: 'f +OH  -OH +CH2OH', fi: 'CHO|CH2|H*OH|H*OH|CH2OH' }, '2-deoxyribose, 2-deoxy-D-ribose')
add('Glyceraldehyde', { sk: 'O=C[C@H](O)CO', fi: 'CHO|H*OH|CH2OH' }, 'D-glyceraldehyde')
add('Dihydroxyacetone', { sk: 'OCC(=O)CO', fi: 'CH2OH|C=O|CH2OH' }, 'DHA')
add('Maltose', { sk: 'OC[C@H]1O[C@H](O[C@H]2[C@H](O)[C@@H](O)[C@H](O)O[C@@H]2CO)[C@H](O)[C@@H](O)[C@@H]1O', hw: 'p  -OH +OH -OH +CH2OH ~ a ~ p +OH -OH +OH  +CH2OH' }, 'α-1,4 glucose')
add('Lactose', { sk: 'OC[C@H]1O[C@@H](O[C@H]2[C@H](O)[C@@H](O)[C@H](O)O[C@@H]2CO)[C@H](O)[C@@H](O)[C@H]1O', hw: 'p  -OH +OH +OH +CH2OH ~ b ~ p +OH -OH +OH  +CH2OH' })
add('Cellobiose', { sk: 'OC[C@H]1O[C@@H](O[C@H]2[C@H](O)[C@@H](O)[C@H](O)O[C@@H]2CO)[C@H](O)[C@@H](O)[C@@H]1O', hw: 'p  -OH +OH -OH +CH2OH ~ b ~ p +OH -OH +OH  +CH2OH' }, 'β-1,4 glucose')
add('Sucrose', { sk: 'OC[C@H]1O[C@H](O[C@]2(CO)O[C@H](CO)[C@@H](O)[C@@H]2O)[C@H](O)[C@@H](O)[C@@H]1O' })
add('UDP-glucose', { sk: 'OC[C@H]1O[C@H](OP([O-])(=O)OP([O-])(=O)OC[C@H]2O[C@H]([C@H](O)[C@@H]2O)n2ccc(=O)[nH]c2=O)[C@H](O)[C@@H](O)[C@@H]1O' }, 'UDPG')

group = 'Fatty acids and ketone bodies'
add('Fatty acyl-CoA', { sk: '[W]CCC(=O)[U]', stands: { U: 'S-CoA', W: 'R' } }, 'acyl-CoA, acyl CoA')
add('trans-Δ²-Enoyl-CoA', { sk: '[W]/C=C/C(=O)[U]', stands: { U: 'S-CoA', W: 'R' } }, 'enoyl-CoA, trans-enoyl-CoA')
add('L-3-Hydroxyacyl-CoA', { sk: '[W][C@H](O)CC(=O)[U]', stands: { U: 'S-CoA', W: 'R' } }, '3-hydroxyacyl-CoA, β-hydroxyacyl-CoA, beta-hydroxyacyl-CoA')
add('3-Ketoacyl-CoA', { sk: '[W]C(=O)CC(=O)[U]', stands: { U: 'S-CoA', W: 'R' } }, 'β-ketoacyl-CoA, beta-ketoacyl-CoA')
add('Malonyl-CoA', { sk: '[O-]C(=O)CC(=O)[U]', stands: { U: 'S-CoA' }, fi: 'COO-|CH2|C=O|S-CoA' })
add('Propionyl-CoA', { sk: 'CCC(=O)[U]', stands: { U: 'S-CoA' } })
add('Acetoacetyl-CoA', { sk: 'CC(=O)CC(=O)[U]', stands: { U: 'S-CoA' } })
add('HMG-CoA', { sk: '[O-]C(=O)C[C@](C)(O)CC(=O)[U]', stands: { U: 'S-CoA' } }, '3-hydroxy-3-methylglutaryl-CoA')
add('Acetoacetate', { sk: 'CC(=O)CC([O-])=O', fi: 'CH3|C=O|CH2|COO-' })
add('β-Hydroxybutyrate', { sk: 'C[C@@H](O)CC([O-])=O', fi: 'COO-|CH2|H*OH|CH3' }, 'beta-hydroxybutyrate, 3-hydroxybutyrate, D-β-hydroxybutyrate, BHB')
add('Acetone', { sk: 'CC(C)=O', fi: 'CH3|C=O|CH3' })
add('Mevalonate', { sk: 'C[C@@](O)(CCO)CC([O-])=O' })
add('Palmitate', { sk: 'CCCCCCCCCCCCCCCC([O-])=O' }, 'palmitic acid, 16:0')
add('Stearate', { sk: 'CCCCCCCCCCCCCCCCCC([O-])=O' }, 'stearic acid, 18:0')
add('Oleate', { sk: 'CCCCCCCC/C=C\\CCCCCCCC([O-])=O' }, 'oleic acid, 18:1')
add('Linoleate', { sk: 'CCCCC/C=C\\C/C=C\\CCCCCCCC([O-])=O' }, 'linoleic acid, 18:2')
add('Arachidonate', { sk: 'CCCCC/C=C\\C/C=C\\C/C=C\\C/C=C\\CCCC([O-])=O' }, 'arachidonic acid, 20:4')
add('Carnitine', { sk: 'C[N+](C)(C)C[C@H](O)CC([O-])=O' }, 'L-carnitine')

group = 'Lipids'
add('Glycerol', { sk: 'OCC(O)CO', fi: 'CH2OH|H*OH|CH2OH' })
add('Glycerol 3-phosphate', { sk: 'OC[C@@H](O)COP([O-])([O-])=O', fi: `CH2OH|HO*H|CH2OPO3${P}` }, 'sn-glycerol 3-phosphate, Gro3P')
add('Triacylglycerol', { sk: 'CCCCCCCC(=O)OCC(OC(=O)CCCCCCC)COC(=O)CCCCCCC' }, 'triglyceride, TAG, trioctanoin')
add('Phosphatidylcholine', { sk: 'CCCCCCCCCCCC(=O)OC[C@H](COP([O-])(=O)OCC[N+](C)(C)C)OC(=O)CCCCCCCCCCC' }, 'PC, lecithin, phospholipid')
add('Cholesterol', { sk: 'C[C@H](CCCC(C)C)[C@H]1CC[C@@H]2[C@@]1(CC[C@H]3[C@H]2CC=C4[C@@]3(CC[C@@H](C4)O)C)C' })
add('Sphingosine', { sk: 'CCCCCCCCCCCCC/C=C/[C@@H](O)[C@@H]([NH3+])CO' })

group = 'Urea cycle and nitrogen'
add('Urea', { sk: 'NC(N)=O' })
add('Carbamoyl phosphate', { sk: 'NC(=O)OP([O-])([O-])=O' })
add('Ornithine', { sk: '[NH3+]CCC[C@H]([NH3+])C([O-])=O', fi: 'COO-|NH3+*H|CH2|CH2|CH2|NH3+' }, 'L-ornithine')
add('Citrulline', { sk: 'NC(=O)NCCC[C@H]([NH3+])C([O-])=O' }, 'L-citrulline')
add('Argininosuccinate', { sk: '[O-]C(=O)C[C@H](NC(=[NH2+])NCCC[C@H]([NH3+])C([O-])=O)C([O-])=O' })
add('Creatine', { sk: 'CN(CC([O-])=O)C(N)=[NH2+]' })
add('Phosphocreatine', { sk: 'CN(CC([O-])=O)C(=[NH2+])NP([O-])([O-])=O' }, 'creatine phosphate')
add('Uric acid', { sk: 'O=C1NC(=O)C2=C(N1)NC(=O)N2' }, 'urate')

group = 'Amino acids'
const aa = (name, three, one, side) => add(name, { sk: side.includes('!') ? side.slice(1) : `[NH3+][C@@H](${side})C([O-])=O` }, `L-${name.toLowerCase()}, ${three}, ${one}`)
aa('Glycine', 'Gly', 'G', '![NH3+]CC([O-])=O')
aa('Alanine', 'Ala', 'A', 'C')
aa('Valine', 'Val', 'V', 'C(C)C')
aa('Leucine', 'Leu', 'L', 'CC(C)C')
aa('Isoleucine', 'Ile', 'I', '![NH3+][C@@H]([C@@H](C)CC)C([O-])=O')
aa('Methionine', 'Met', 'M', 'CCSC')
aa('Proline', 'Pro', 'P', '![O-]C(=O)[C@@H]1CCC[NH2+]1')
aa('Phenylalanine', 'Phe', 'F', 'Cc1ccccc1')
aa('Tyrosine', 'Tyr', 'Y', 'Cc1ccc(O)cc1')
aa('Tryptophan', 'Trp', 'W', 'Cc1c[nH]c2ccccc12')
aa('Serine', 'Ser', 'S', 'CO')
aa('Threonine', 'Thr', 'T', '![NH3+][C@@H]([C@H](O)C)C([O-])=O')
aa('Cysteine', 'Cys', 'C', 'CS')
aa('Asparagine', 'Asn', 'N', 'CC(N)=O')
aa('Glutamine', 'Gln', 'Q', 'CCC(N)=O')
aa('Aspartate', 'Asp', 'D', 'CC([O-])=O')
aa('Glutamate', 'Glu', 'E', 'CCC([O-])=O')
aa('Lysine', 'Lys', 'K', 'CCCC[NH3+]')
aa('Arginine', 'Arg', 'R', 'CCCNC(N)=[NH2+]')
aa('Histidine', 'His', 'H', 'Cc1c[nH]cn1')
add('Glutathione', { sk: '[NH3+][C@@H](CCC(=O)N[C@@H](CS)C(=O)NCC([O-])=O)C([O-])=O' }, 'GSH')
add('GABA', { sk: '[NH3+]CCCC([O-])=O' }, 'γ-aminobutyrate')

group = 'Nucleotides'
const ribo = '[C@H]1O[C@H]([C@H](O)[C@@H]1O)', chain = n => '[O-]' + 'P([O-])(=O)O'.repeat(n) + 'C'
const ADE = 'n1cnc2c(N)ncnc12', GUA = 'n1cnc2c(=O)[nH]c(N)nc12'
add('ATP', { sk: chain(3) + ribo + ADE, nu: 'A 3' }, 'adenosine triphosphate')
add('ADP', { sk: chain(2) + ribo + ADE, nu: 'A 2' }, 'adenosine diphosphate')
add('AMP', { sk: chain(1) + ribo + ADE, nu: 'A 1' }, 'adenosine monophosphate')
add('cAMP', { sk: '[O-]P1(=O)OC[C@H]2O[C@H]([C@H](O)[C@@H]2O1)' + ADE }, 'cyclic AMP')
add('GTP', { sk: chain(3) + ribo + GUA, nu: 'G 3' })
add('GDP', { sk: chain(2) + ribo + GUA, nu: 'G 2' })
add('UTP', { sk: chain(3) + ribo + 'n1ccc(=O)[nH]c1=O', nu: 'U 3' })
add('UDP', { sk: chain(2) + ribo + 'n1ccc(=O)[nH]c1=O', nu: 'U 2' })
add('CTP', { sk: chain(3) + ribo + 'n1ccc(N)nc1=O', nu: 'C 3' })
add('dATP', { sk: chain(3) + '[C@H]1O[C@H](C[C@@H]1O)' + ADE, nu: 'A 3 H' })
add('Adenosine', { sk: 'OC' + ribo + ADE, nu: 'A 0' })
add('Adenine', { sk: 'Nc1ncnc2[nH]cnc12' })
add('Guanine', { sk: 'Nc1nc2[nH]cnc2c(=O)[nH]1' })
add('Cytosine', { sk: 'Nc1cc[nH]c(=O)n1' })
add('Thymine', { sk: 'Cc1c[nH]c(=O)[nH]c1=O' })
add('Uracil', { sk: 'O=c1cc[nH]c(=O)[nH]1' })

group = 'Cofactors'
const NIC = '[C@H]1O[C@H]([C@H](O)[C@@H]1O)', PP = 'OP([O-])(=O)OP([O-])(=O)OC'
add('NAD⁺', { sk: 'NC(=O)c1ccc[n+](c1)[C@@H]1O[C@H](C' + PP + '[C@H]2O[C@H]([C@H](O)[C@@H]2O)n2cnc3c(N)ncnc23)[C@@H](O)[C@H]1O' }, 'NAD+, NAD')
add('NADH', { sk: 'NC(=O)C1=CN(C=CC1)[C@@H]1O[C@H](C' + PP + '[C@H]2O[C@H]([C@H](O)[C@@H]2O)n2cnc3c(N)ncnc23)[C@@H](O)[C@H]1O' })
add('Nicotinamide (NAD⁺ ring)', { sk: 'NC(=O)c1ccc[n+](c1)[W]', stands: { W: 'R' } }, 'nicotinamide ring, NAD+ ring')
add('Dihydronicotinamide (NADH ring)', { sk: 'NC(=O)C1=CN(C=CC1)[W]', stands: { W: 'R' } }, 'NADH ring')
add('FAD', { sk: 'Cc1cc2nc3c(=O)[nH]c(=O)nc-3n(C[C@H](O)[C@H](O)[C@H](O)C' + PP + '[C@H]3O[C@H]([C@H](O)[C@@H]3O)n3cnc4c(N)ncnc34)c2cc1C' }, 'flavin adenine dinucleotide')
add('Flavin (FAD ring)', { sk: 'Cc1cc2nc3c(=O)[nH]c(=O)nc-3n([W])c2cc1C', stands: { W: 'R' } }, 'isoalloxazine')
add('Reduced flavin (FADH₂ ring)', { sk: 'Cc1cc2Nc3c(=O)[nH]c(=O)[nH]c3N([W])c2cc1C', stands: { W: 'R' } }, 'FADH2 ring')
add('Coenzyme A', { sk: 'CC(C)(COP([O-])(=O)OP([O-])(=O)OC[C@H]1O[C@H]([C@H](O)[C@@H]1OP([O-])([O-])=O)' + ADE + ')[C@@H](O)C(=O)NCCC(=O)NCCS' }, 'CoA, CoASH, CoA-SH')
add('Thiamine pyrophosphate', { sk: 'Cc1c(CCOP([O-])(=O)OP([O-])([O-])=O)sc[n+]1Cc1cnc(C)nc1N' }, 'TPP, thiamine diphosphate')
add('Lipoate', { sk: '[O-]C(=O)CCCC[C@@H]1CCSS1' }, 'lipoic acid')
add('Pyridoxal phosphate', { sk: 'Cc1ncc(COP([O-])([O-])=O)c(C=O)c1O' }, 'PLP')
add('Biotin', { sk: '[O-]C(=O)CCCC[C@@H]1SC[C@@H]2NC(=O)N[C@H]12' })
add('Ubiquinone', { sk: 'COC1=C(OC)C(=O)C([W])=C(C)C1=O', stands: { W: 'R' } }, 'CoQ, coenzyme Q')
add('Ubiquinol', { sk: 'COc1c(OC)c(O)c([W])c(C)c1O', stands: { W: 'R' } }, 'QH2, CoQH2')

group = 'Signals and drugs'
add('Epinephrine', { sk: 'C[NH2+]C[C@H](O)c1ccc(O)c(O)c1' }, 'adrenaline')
add('Dopamine', { sk: '[NH3+]CCc1ccc(O)c(O)c1' })
add('Serotonin', { sk: '[NH3+]CCc1c[nH]c2ccc(O)cc12' })
add('Histamine', { sk: '[NH3+]CCc1c[nH]cn1' })
add('Acetylcholine', { sk: 'CC(=O)OCC[N+](C)(C)C' })
add('Aspirin', { sk: 'CC(=O)Oc1ccccc1C([O-])=O' }, 'acetylsalicylate')
add('Caffeine', { sk: 'Cn1cnc2c1c(=O)n(C)c(=O)n2C' })

const plain = s => s.toLowerCase().normalize('NFKD').replace(/α/g, 'alpha').replace(/β/g, 'beta').replace(/γ/g, 'gamma').replace(/δ/g, 'delta').replace(/ω/g, 'omega').replace(/⁺/g, '+').replace(/[\s\-‐–_,()′']/g, '')
const names = new Map()
for (const e of LIBRARY) for (const n of [e.name, ...e.also]) if (!names.has(plain(n))) names.set(plain(n), e)

export const find = name => names.get(plain(name)) ?? names.get(plain(name).replace(/^[ld](?=[a-z]{4})/, ''))

export function search(text) {
  const q = plain(text)
  if (!q) return LIBRARY
  const score = e => Math.min(...[e.name, ...e.also].map(n => { const p = plain(n); return p === q ? 0 : p.startsWith(q) ? 1 : p.includes(q) ? 2 : 9 }))
  return LIBRARY.map(e => [score(e), e]).filter(([s]) => s < 9).sort((a, b) => a[0] - b[0]).map(([, e]) => e)
}

let byKey
/** The library entry with this structure, from a key made by describe(). */
export function identify(key, full) {
  if (!byKey) {
    byKey = new Map()
    for (const e of LIBRARY) for (const s of [full(e), e.open]) if (s) { const k = keyOf(s); if (!byKey.has(k)) byKey.set(k, e) }
  }
  return byKey.get(key)
}
