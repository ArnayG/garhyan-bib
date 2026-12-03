/* Real-world-shaped samples shared by the import/export tests. */

export const GOOGLE_SCHOLAR = `@article{lecun2015deep,
  title={Deep learning},
  author={LeCun, Yann and Bengio, Yoshua and Hinton, Geoffrey},
  journal={nature},
  volume={521},
  number={7553},
  pages={436--444},
  year={2015},
  publisher={Nature Publishing Group UK London}
}

@inproceedings{vaswani2017attention,
  title={Attention is all you need},
  author={Vaswani, Ashish and Shazeer, Noam and Parmar, Niki and Uszkoreit, Jakob and Jones, Llion and Gomez, Aidan N and Kaiser, {\\L}ukasz and Polosukhin, Illia},
  booktitle={Advances in neural information processing systems},
  volume={30},
  year={2017}
}

@book{goodfellow2016deep,
  title={Deep learning},
  author={Goodfellow, Ian and Bengio, Yoshua and Courville, Aaron and Bengio, Yoshua},
  volume={1},
  year={2016},
  publisher={MIT press Cambridge}
}

@phdthesis{smith2010thesis,
  title={A thesis about things},
  author={Smith, John},
  year={2010},
  school={Stanford University}
}`;

export const ZOTERO_BIBTEX = `
@article{muller_dna_2020,
	title = {The {DNA} of {\\"O}sterreich: {A} {Study} \\& more},
	volume = {12},
	issn = {1234-5678},
	shorttitle = {The {DNA} of {\\"O}sterreich},
	url = {https://example.com/a_b?x=1&y=2},
	doi = {10.1000/xyz123},
	abstract = {An abstract with 50\\% things.},
	language = {en},
	number = {3},
	urldate = {2022-01-02},
	journal = {Journal of Things},
	author = {M{\\"u}ller, J{\\"o}rg and van der Berg, Anna and {World Health Organization}},
	month = mar,
	year = {2020},
	note = {Publisher: Wiley},
	keywords = {genetics, austria},
	pages = {1--10},
}

@book{doe_book_1999,
	address = {New York},
	edition = {2},
	title = {A {Book}},
	isbn = {978-0-306-40615-7},
	publisher = {Penguin},
	author = {Doe, Jane},
	year = {1999},
}

@misc{noauthor_web_nodate,
	title = {A web page},
	url = {https://example.org/page},
	urldate = {2023-05-06},
	journal = {Example Site},
}
`;

export const BIBLATEX = `@string{ieee = "IEEE"}
@online{site2021,
  author = {Doe, Jane},
  title = {Web resource},
  date = {2021-04-05},
  urldate = {2022-01-02},
  url = {https://example.com},
  organization = {Example Org},
}
@article{art2019,
  author = {Smith, A. and Jones, B.},
  title = {An article},
  subtitle = {With a subtitle},
  journaltitle = {Journal Title},
  date = {2019-07},
  volume = {4},
  issue = {2},
  pages = {11--20},
  eprint = {1234567},
  eprinttype = {pubmed},
}
@inproceedings{conf2020paper,
  author = {Lee, K.},
  title = {Paper},
  crossref = {conf2020},
  pages = {5--9},
}
@proceedings{conf2020,
  title = {Proceedings of the Conference},
  editor = {Chair, Big},
  publisher = ieee # { Press},
  location = {Berlin},
  year = {2020},
}
@misc{arxivpaper,
  author = {Researcher, R.},
  title = {Preprint},
  eprint = {2101.00001},
  archiveprefix = {arXiv},
  year = {2021},
}`;

export const RIS_ZOTERO = `TY  - JOUR
TI  - The title of the article
AU  - Smith, John
AU  - Doe, Jane A.
T2  - Journal of Examples
AB  - An abstract
  that continues.
DA  - 2020/03/04/
PY  - 2020
DO  - 10.1234/abc.567
VL  - 12
IS  - 3
SP  - 100
EP  - 110
SN  - 1234-5678
UR  - https://example.com/article
Y2  - 2021/01/02/
KW  - one
KW  - two
ER  - 

TY  - BOOK
TI  - A Book
AU  - Author, An
CY  - London
PB  - Publisher
PY  - 2001
SN  - 9780306406157
ET  - 3rd
SP  - 320
ER  - 

TY  - CHAP
TI  - A Chapter
AU  - Writer, W.
A2  - Editor, E.
T2  - The Edited Book
PY  - 2005
SP  - 10
EP  - 30
ER  - 
`;

export const RIS_ENDNOTE = `TY  - ELEC
T1  - Web page title
A1  - Organization Name
Y1  - 2019///
UR  - https://example.org
Y2  - March 5, 2020
ER  - 
TY  - NEWS
T1  - News story
A1  - Reporter, R
JF  - The Daily Paper
Y1  - 2018
DA  - Mar 3
M3  - 10.5555/newsdoi
ER  - 
TY  - THES
T1  - My thesis
A1  - Student, S
PB  - Some University
PY  - 2015
M3  - Doctoral dissertation
ER  - 
`;

export const RIS_PUBMED = `TY  - JOUR
DB  - PubMed
AU  - Garcia, Maria
AU  - Chen, Li
T1  - Effects of something on something else.
LA  - eng
SN  - 1476-4687
SN  - 0028-0836
Y1  - 2021/05/
JF  - Nature
JA  - Nature
VL  - 593
IS  - 7857
SP  - 100
EP  - 105
DO  - 10.1038/s41586-021-00001-1
UR  - https://pubmed.ncbi.nlm.nih.gov/33000000
ER  - 
`;

export const NBIB = `PMID- 31452104
OWN - NLM
STAT- MEDLINE
DP  - 2019 Sep
TI  - A very long title that wraps onto
      the next line.
PG  - 1234-9
LID - 10.1016/j.example.2019.01.001 [doi]
AB  - Background: something.
      More abstract.
FAU - van den Berg, Jan Willem
AU  - van den Berg JW
FAU - O'Brien, Mary
AU  - O'Brien M
CN  - Example Consortium
LA  - eng
PT  - Journal Article
TA  - J Example
JT  - Journal of examples
IS  - 1234-5678 (Print)
IS  - 8765-4321 (Electronic)
VI  - 45
IP  - 9
AID - S0000-0000(19)00000-0 [pii]
AID - 10.1016/j.example.2019.01.001 [doi]
PMC - PMC6543210

PMID- 30000001
TI  - Second record.
AU  - Smith J
DP  - 2018 Mar 15
JT  - Other journal
`;
