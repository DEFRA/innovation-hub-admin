/**
 * What each section of the card form is for, and a short example from a made-up card, so a new
 * author can see what is asked (FR-006). The examples are invented for this form: they come from
 * no real card. The fields themselves, their labels and limits, come from the backend.
 */
export const sectionHelp = {
  about: {
    purpose:
      'Readers meet the title and the line about the card first. The title names the idea in a few words. The line says who it is for, or when it helps.',
    example: [
      ['Title', 'One calendar for farm visits'],
      [
        'A line about the card',
        'For teams who visit the same farms in the same season.'
      ]
    ]
  },
  problem: {
    purpose:
      'What is wrong today, as the people it affects would put it. A few short paragraphs.',
    example: [
      [
        'The problem',
        'Three teams visit the same farm in the same month. Each asks the same questions, and the farmer loses a day to each visit.'
      ]
    ]
  },
  idea: {
    purpose:
      'What you propose, in plain words: the change it makes, not the technology behind it.',
    example: [
      [
        'The idea',
        'One shared calendar of visits, so teams going to the same farm can go together.'
      ]
    ]
  },
  example: {
    purpose:
      'A short scene of the idea at work, told as a story about one person.',
    example: [
      [
        'The example',
        'Sam gets one message: two teams will visit together on Tuesday. She answers their questions once, and is back in the field by noon.'
      ]
    ]
  },
  smallest: {
    purpose:
      'The smallest thing a team could try to learn whether the idea works, and more about it if it helps.',
    example: [
      [
        'The first thing to try',
        'Share one month of visits between two teams in one county.'
      ]
    ]
  },
  value: {
    purpose:
      'Where the idea adds value, who it helps, what it changes and roughly how much. Figures and points are optional.',
    example: [
      ['Who it helps', 'Farmers, and the teams who visit them.'],
      ['Figures', '3 days: saved for each farm in a year']
    ]
  },
  connected: {
    purpose:
      'The Defra work this idea relates to, one piece of work on each line.',
    example: [['Related Defra work', 'A review of farm inspections']]
  },
  standalone: {
    purpose:
      'Whether the idea can run on its own, or needs other work done first.',
    example: [
      [
        'How it stands alone',
        'It can run on its own: it needs only a shared calendar.'
      ]
    ]
  },
  explore: {
    purpose:
      'What is still unknown. The hypothesis is needed: what you expect to happen, and how you would know.',
    example: [
      [
        'The hypothesis',
        'If teams share their calendars, farms will get fewer visits, and we will see it in the visits each farm gets.'
      ]
    ]
  },
  evidence: {
    purpose:
      'Where the idea comes from: who you spoke to, what they said and what you found. All of it is optional.',
    example: [
      ['Quotes', '“We answer the same questions three times a year.” A farmer']
    ]
  }
}

/** The hint under a prose field: the few ways its text can be formatted. */
export const proseHint = (field) =>
  field.paragraphsOnly
    ? 'Write in paragraphs, with a blank line between them. You can make words bold with **two stars** on each side, and add a link as [the words](https://the.address).'
    : 'Leave a blank line between paragraphs. You can make words bold with **two stars** on each side, start each line of a list with a dash and a space (- ), and add a link as [the words](https://the.address).'
