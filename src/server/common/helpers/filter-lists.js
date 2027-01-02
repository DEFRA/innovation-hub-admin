/**
 * The filters of "Find an idea" (spec 005), in the order the reader's page shows them, with the
 * words for each. The backend keeps the lists.
 */
export const filterWords = {
  group: { list: 'Delivery groups', one: 'delivery group' },
  theme: { list: 'Themes', one: 'theme' },
  mission: { list: 'Missions', one: 'mission' },
  status: { list: 'Statuses', one: 'status' }
}

export const filterNames = Object.keys(filterWords)
