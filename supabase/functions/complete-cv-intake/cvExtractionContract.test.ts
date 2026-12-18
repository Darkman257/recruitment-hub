import { validateExtraction } from '../_shared/cvExtractionContract.ts';

type TestPayload = {
  extraction_version: string;
  candidate: Record<string, unknown>;
  raw_text: string;
  field_evidence: Record<string, Record<string, unknown>>;
};

function candidateOf(result: NonNullable<ReturnType<typeof validateExtraction>>): Record<string, unknown> {
  return result.extraction.candidate as Record<string, unknown>;
}

const base: TestPayload = {
  extraction_version: 'test-v1',
  candidate: {
    full_name: 'Test Candidate',
    phone: null,
    email: 'test@example.com',
    current_role: 'Accountant',
    years_experience: 5,
    skills: ['Excel'],
  },
  raw_text: 'Test Candidate\nAccountant\n5 years',
  field_evidence: {
    full_name: { source_text: 'Test Candidate', page: 1, confidence: 0.99 },
    email: { source_text: 'test@example.com', page: 1, confidence: 0.99 },
    current_role: { source_text: 'Accountant', page: 1, confidence: 0.95 },
    years_experience: { source_text: '5 years', page: 1, confidence: 0.93 },
    skills: { source_text: 'Excel', page: 2, confidence: 0.9 },
  },
};

Deno.test('accepts an optional missing phone without inventing a value', () => {
  const result = validateExtraction(base);
  if (!result) throw new Error('Expected a valid extraction object');
  if (candidateOf(result).phone !== null) throw new Error('Missing phone must remain null');
  if (result.reviewReasons.length !== 0) throw new Error(`Unexpected review reasons: ${result.reviewReasons.join(',')}`);
});

Deno.test('flags populated fields without source evidence', () => {
  const input = structuredClone(base);
  delete input.field_evidence.current_role;
  const result = validateExtraction(input);
  if (!result?.reviewReasons.includes('missing_evidence:current_role')) {
    throw new Error('Expected missing evidence to trigger review');
  }
});

Deno.test('flags low-confidence extracted fields for human review', () => {
  const input = structuredClone(base);
  input.field_evidence.current_role.confidence = 0.42;
  const result = validateExtraction(input);
  if (!result?.reviewReasons.includes('low_confidence:current_role')) {
    throw new Error('Expected low confidence to trigger review');
  }
});

Deno.test('does not create a candidate name when the CV has no name', () => {
  const input = structuredClone(base);
  input.candidate.full_name = null;
  const result = validateExtraction(input);
  if (!result?.reviewReasons.includes('missing_full_name')) {
    throw new Error('Expected missing full name to trigger review');
  }
  if (candidateOf(result).full_name !== null) {
    throw new Error('The parser must not invent a candidate name');
  }
});

Deno.test('rejects invalid email values without preserving them as email', () => {
  const input = structuredClone(base);
  input.candidate.email = 'not-an-email';
  const result = validateExtraction(input);
  if (result ? candidateOf(result).email : undefined !== null) {
    throw new Error('Invalid email should be normalized to null');
  }
  if (!result?.reviewReasons.includes('invalid_email')) {
    throw new Error('Invalid email should trigger review');
  }
});

Deno.test('rejects a non-object extraction payload', () => {
  if (validateExtraction({ candidate: [] }) !== null) {
    throw new Error('Expected invalid candidate shape to be rejected');
  }
});
