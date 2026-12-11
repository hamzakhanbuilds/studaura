"""Starter questions built from a student's own notes.

A blank question box is the hardest part for a first-time user. These suggestions
come straight from the words in the uploaded file, so they retrieve well and the
answers still go through the normal citation check: nothing here bypasses it.
"""

import re
from collections import Counter

_HEADING_RE = re.compile(r"^#{1,6}\s+(.+)$")
_WORD_RE = re.compile(r"[A-Za-z][A-Za-z\-]*")

_STOPWORDS = frozenset(
    """
    about above after again against along among another around because before
    being below between both cannot could does doing during each either every
    first following found from further given having here however into itself
    later least less many might more most much must never often only other
    others over same several should since some still such than that their them
    themselves then there these they thing things this those though three
    through together under until upon using usually very were what when where
    whether which while whole will with within without would your yours
    called example important include includes including known makes means
    number second shown takes which people often also happen happens happened
    change changes changed matter matters works working remember tip tips quick
    notes study sample written
    """.split()
)


def _is_content_word(word: str, min_len: int) -> bool:
    return len(word) >= min_len and word.lower() not in _STOPWORDS


def suggest_questions(texts: list[str], limit: int = 4) -> list[str]:
    """Return up to ``limit`` plain-language questions grounded in ``texts``.

    Terms are ranked by how often the notes use them; two-word terms that recur
    ("carbon dioxide", "Calvin cycle") beat single words, and words that appear in
    section headings get a boost because they name what the notes are about.
    """
    unigram_freq: Counter[str] = Counter()
    bigram_freq: Counter[str] = Counter()
    heading_words: set[str] = set()
    keep_case: set[str] = set()
    seen_lower: set[str] = set()

    for text in texts:
        words = _WORD_RE.findall(text)
        for sentence in re.split(r"[.!?:;]\s+", text):
            for idx, word in enumerate(_WORD_RE.findall(sentence)):
                if word.islower():
                    seen_lower.add(word)
                elif idx > 0 or any(c.isupper() for c in word[1:]):
                    keep_case.add(word)
        heading = _HEADING_RE.match(text.strip())
        if heading:
            # Headings name the topic: they boost terms but are not counted as uses.
            heading_words.update(w.lower() for w in _WORD_RE.findall(heading.group(1)))
            continue
        unigram_freq.update(w.lower() for w in words if _is_content_word(w, 5))
        bigram_freq.update(
            f"{a.lower()} {b.lower()}"
            for a, b in zip(words, words[1:], strict=False)
            if _is_content_word(a, 4) and _is_content_word(b, 4)
        )

    scores: dict[str, float] = {}
    for bigram, count in bigram_freq.items():
        if count >= 2:
            scores[bigram] = count * 1.5 + sum(
                2.0 for part in bigram.split() if part in heading_words
            )
    covered = {part for bigram in scores for part in bigram.split()}
    recurring = sum(1 for count in unigram_freq.values() if count >= 2)
    min_count = 2 if recurring >= limit else 1
    for word, count in unigram_freq.items():
        if word not in covered and count >= min_count:
            scores[word] = count + (2.0 if word in heading_words else 0.0)

    case_map = {w.lower(): w for w in keep_case if w.lower() not in seen_lower}

    def shown(term: str) -> str:
        return " ".join(case_map.get(part, part) for part in term.split())

    templates = ("What is {term}?", "Why is {term} important?", "Explain {term} in simple words")
    questions: list[str] = []
    for term, _ in sorted(scores.items(), key=lambda item: (-item[1], item[0])):
        if len(questions) >= limit:
            break
        questions.append(templates[len(questions) % len(templates)].format(term=shown(term)))
    return questions
