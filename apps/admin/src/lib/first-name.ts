/** "Krzysztof" of "Krzysztof Example": how the panel calls a person of the team in a line of text. */
export const firstNameOf = (name: string | null) => name?.trim().split(/\s+/)[0] || 'someone'
