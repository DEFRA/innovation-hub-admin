import {
  controlsFor,
  fieldsFromForm,
  idFor,
  isEditable,
  sectionStatus
} from './form.js'

const section = {
  key: 'made-up',
  title: 'A made-up section',
  fields: [
    { path: 'title', label: 'Title', type: 'text', needed: true, limit: 80 },
    {
      path: 'explore.hypothesis',
      label: 'The hypothesis',
      type: 'prose',
      needed: true,
      limit: 2000
    },
    {
      path: 'connectedIdeas.defraWork',
      label: 'Related Defra work',
      type: 'texts',
      needed: false,
      maxItems: 2,
      limit: 200
    },
    {
      path: 'value.stats',
      label: 'Figures',
      type: 'stats',
      needed: false,
      maxItems: 6,
      limits: { figure: 20, label: 250 }
    },
    {
      path: 'evidence.quotes',
      label: 'Quotes',
      type: 'quotes',
      needed: false,
      maxItems: 6,
      limits: { text: 400, role: 100 }
    },
    {
      path: 'evidence.findings',
      label: 'Findings',
      type: 'findings',
      needed: false,
      maxItems: 6,
      maxSubItems: 2,
      limits: { title: 120, figure: 20, text: 300, source: 200 }
    }
  ]
}

describe('the card form', () => {
  test('names each control’s id after its path', () => {
    expect(idFor('title')).toBe('title')
    expect(idFor('value.stats[0].figure')).toBe('value-stats-0-figure')
    expect(idFor('evidence.findings[1].items')).toBe(
      'evidence-findings-1-items'
    )
  })

  test('reads the posted form into the backend’s shape, dropping blank items', () => {
    const fields = fieldsFromForm(section, {
      crumb: 'made-up',
      title: '  A made-up title  ',
      'explore.hypothesis': 'If so,\r\nthen this.\r\n\r\n',
      'connectedIdeas.defraWork[0]': 'Made-up work',
      'connectedIdeas.defraWork[1]': ' ',
      'value.stats[0].figure': '3 days',
      'value.stats[0].label': 'saved',
      'value.stats[1].figure': '',
      'value.stats[1].label': '',
      'evidence.quotes[0].text': 'Made up.',
      'evidence.quotes[0].role': '',
      'evidence.findings[0].title': 'A finding',
      'evidence.findings[0].items[0].figure': '',
      'evidence.findings[0].items[0].text': 'Found',
      'evidence.findings[0].items[0].source': 'A survey',
      'evidence.findings[0].items[1].text': '',
      'evidence.findings[1].title': '',
      'evidence.findings[1].items[0].text': ''
    })

    expect(fields).toEqual({
      title: 'A made-up title',
      explore: { hypothesis: 'If so,\nthen this.' },
      connectedIdeas: { defraWork: ['Made-up work'] },
      value: { stats: [{ figure: '3 days', label: 'saved' }] },
      evidence: {
        quotes: [{ text: 'Made up.' }],
        findings: [
          { title: 'A finding', items: [{ text: 'Found', source: 'A survey' }] }
        ]
      }
    })
  })

  test('takes the list items in the order of their numbers, gaps and all', () => {
    const fields = fieldsFromForm(section, {
      'connectedIdeas.defraWork[10]': 'Third',
      'connectedIdeas.defraWork[2]': 'Second',
      'connectedIdeas.defraWork[0]': 'First'
    })

    expect(fields.connectedIdeas.defraWork).toEqual([
      'First',
      'Second',
      'Third'
    ])
  })

  test('lays out each list with one blank slot, while it has room', () => {
    const controls = controlsFor(section, {
      connectedIdeas: { defraWork: ['One', 'Two'] },
      value: { stats: [{ figure: '3', label: 'made up' }] },
      evidence: {
        findings: [{ title: 'A finding', items: [{ text: 'Found' }] }]
      }
    })
    const control = (path) => controls.find((each) => each.path === path)

    expect(
      control('connectedIdeas.defraWork').items.map(({ value }) => value)
    ).toEqual(['One', 'Two'])
    expect(control('value.stats').items).toEqual([
      {
        figure: {
          name: 'value.stats[0].figure',
          id: 'value-stats-0-figure',
          error: undefined,
          value: '3'
        },
        label: {
          name: 'value.stats[0].label',
          id: 'value-stats-0-label',
          error: undefined,
          value: 'made up'
        }
      },
      {
        figure: {
          name: 'value.stats[1].figure',
          id: 'value-stats-1-figure',
          error: undefined,
          value: ''
        },
        label: {
          name: 'value.stats[1].label',
          id: 'value-stats-1-label',
          error: undefined,
          value: ''
        }
      }
    ])
    const findings = control('evidence.findings').items
    expect(findings).toHaveLength(2)
    expect(findings[0].items.map((item) => item.text.value)).toEqual([
      'Found',
      ''
    ])
    expect(findings[1].items).toHaveLength(1)
  })

  test('puts each problem by its control', () => {
    const controls = controlsFor(
      section,
      { value: { stats: [{ figure: '3' }] } },
      {
        title: 'Enter a title',
        'value.stats[0].label': 'Figure 1 needs its label',
        'evidence.findings[0].items': 'Finding 1 needs at least one item'
      }
    )

    expect(controls[0]).toMatchObject({
      id: 'title',
      value: '',
      error: 'Enter a title'
    })
    expect(controls[3].items[0].label.error).toBe('Figure 1 needs its label')
    expect(controls[5].items[0]).toMatchObject({
      id: 'evidence-findings-0-items',
      error: 'Finding 1 needs at least one item'
    })
  })

  test.each([
    [
      'to do while a needed field is blank',
      { fields: {}, missing: ['title'] },
      'to-do'
    ],
    [
      'done once answered',
      { fields: { title: 'Made up' }, missing: [] },
      'done'
    ],
    [
      'optional when it needs nothing and has nothing',
      { fields: {}, missing: [] },
      'optional'
    ]
  ])('a section is %s', (_what, card, status) => {
    expect(
      sectionStatus({ fields: [section.fields[0], section.fields[2]] }, card)
    ).toBe(status)
  })

  test.each([
    [{ status: 'draft' }, true],
    [{ status: 'returned' }, true],
    [{ status: 'submitted' }, false],
    [{ status: 'published' }, false],
    [{ status: 'published', change: { status: 'draft' } }, true],
    [{ status: 'published', change: { status: 'submitted' } }, false]
  ])('%o can be changed: %s', (card, editable) => {
    expect(isEditable(card)).toBe(editable)
  })
})
