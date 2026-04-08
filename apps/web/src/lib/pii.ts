const patterns = [
  {
    key: 'cpf',
    regex: /\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/g,
    message: 'CPF detectado no texto.',
  },
  {
    key: 'telefone',
    regex: /\b(?:\+?55\s?)?(?:\(?\d{2}\)?\s?)?(?:9\d{4}|\d{4})-?\d{4}\b/g,
    message: 'Telefone detectado no texto.',
  },
  {
    key: 'email',
    regex: /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi,
    message: 'E-mail detectado no texto.',
  },
  {
    key: 'endereco',
    regex:
      /\b(rua|avenida|av\.|travessa|alameda|rodovia|bairro|cep)\b/gi,
    message: 'Possível endereço detectado no texto.',
  },
]

export function detectSensitiveContent(text?: string): string[] {
  if (!text) return []

  const findings: string[] = []
  for (const pattern of patterns) {
    if (pattern.regex.test(text)) {
      findings.push(pattern.message)
    }
    pattern.regex.lastIndex = 0
  }

  return findings
}
