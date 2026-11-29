export interface JourneyStage {
  num: string;
  title: string;
  description: string;
  highlights?: string[];
}

export interface UseCaseScenario {
  num: number;
  title: string;
  description: string;
}

export interface UseCaseCategory {
  num: string;
  title: string;
  intro: string;
  featured?: boolean;
  scenarios: UseCaseScenario[];
}

export const THERAPIST_JOURNEY_STAGES: JourneyStage[] = [
  {
    num: '01',
    title: 'Enter your practice space',
    description:
      'Create a therapist account or sign in to your private practice desk. You can note the conversational skills you want to focus on—such as active listening, asking open-ended questions, exploring emotions, or managing silence—to guide your post-session reflection.',
  },
  {
    num: '02',
    title: 'Discover and choose an AI client',
    description:
      'Browse the four fictional clients, read their introductory background, understand their initial concerns, and listen to their pre-recorded voice introduction. Client profiles provide starting context rather than a fixed script.',
  },
  {
    num: '03',
    title: 'Enter the conversation',
    description:
      'Start a live voice session and speak naturally through your microphone. The AI client responds conversationally, so the interaction feels like a real exchange rather than a predetermined list of questions and answers.',
  },
  {
    num: '04',
    title: 'Explore an unpredictable conversation',
    description:
      'The client responds according to their background, personality, and the conversation so far. They may hesitate, avoid certain subjects, disagree, or gradually become more comfortable—giving you space to practise listening, asking questions, and responding thoughtfully.',
  },
  {
    num: '05',
    title: 'Review the conversation',
    description:
      'After ending the session, review the actual transcript alongside a session summary, a formative reflection scorecard (not a validated measure of clinical competence), and a downloadable PDF record you can bring to supervision.',
    highlights: [
      'What the client discussed',
      'Questions you asked',
      'Important disclosures',
      'Topics that remained unresolved',
      'Areas for further reflection',
    ],
  },
  {
    num: '06',
    title: 'Return to the same client',
    description:
      'Return days later for another session with the same client. They remember relevant details from earlier meetings and can revisit prior topics, share what happened afterwards, or introduce new developments.',
  },
];

export const THREE_SESSION_CONTINUITY = [
  {
    session: 'Session 01',
    title: 'Establishing initial understanding',
    description:
      'Meeting the client for the first time, building initial comfort, and exploring what brought them in.',
  },
  {
    session: 'Session 02',
    title: 'Returning to what was discussed',
    description:
      'Checking in on earlier conversations, exploring what happened since, and noticing how the client responded.',
  },
  {
    session: 'Session 03+',
    title: 'Deepening ongoing threads',
    description:
      'Continuing unresolved discussions, exploring recurring themes, and understanding how the client’s perspective may have evolved.',
  },
];

export const USE_CASE_CATEGORIES: UseCaseCategory[] = [
  {
    num: '01',
    title: 'Building a therapeutic relationship',
    intro: 'Practise establishing trust, understanding a client, and creating space for an open conversation.',
    scenarios: [
      {
        num: 1,
        title: 'First-session conversations',
        description:
          'Practise starting a conversation when very little is known about the client (such as meeting Anonymous).',
      },
      {
        num: 2,
        title: 'Hesitant clients',
        description:
          'Practise engaging clients who are reluctant or uncomfortable sharing personal information.',
      },
      {
        num: 3,
        title: 'Building trust over time',
        description:
          'Explore how conversations can develop as clients gradually become more comfortable across turns and sessions.',
      },
      {
        num: 4,
        title: 'Clients unsure of their concerns',
        description:
          'Practise helping clients articulate what brings them into a conversation when they cannot clearly identify it themselves.',
      },
    ],
  },
  {
    num: '02',
    title: 'Exploring emotions and personal experiences',
    intro: 'Practise exploring feelings, personal experiences, and the meaning clients attach to them.',
    scenarios: [
      {
        num: 5,
        title: 'Emotional awareness',
        description:
          'Work with clients who struggle to recognise or express what they are feeling.',
      },
      {
        num: 6,
        title: 'Intellectualising emotions',
        description:
          'Practise responding when clients explain experiences logically or practically while avoiding how they feel.',
      },
      {
        num: 7,
        title: 'Self-worth and achievement',
        description:
          'Explore self-criticism, comparison, performance pressure, and feelings of inadequacy.',
      },
      {
        num: 8,
        title: 'Family expectations',
        description:
          'Practise exploring family responsibilities, expectations, relationships, and personal boundaries (for example, with Kabir or Maya).',
      },
      {
        num: 9,
        title: 'Identity and life transitions',
        description:
          'Work with clients navigating changes in identity, relationships, careers, or life circumstances (such as Kabir or Liam).',
      },
    ],
  },
  {
    num: '03',
    title: 'Navigating difficult conversations',
    intro: 'Practise staying engaged when conversations become uncomfortable, unpredictable, or challenging.',
    scenarios: [
      {
        num: 10,
        title: 'Avoidance and resistance',
        description:
          'Work with clients who change the subject, withdraw, or avoid discussing difficult topics.',
      },
      {
        num: 11,
        title: 'Disagreement and misunderstanding',
        description:
          'Practise responding non-defensively when clients challenge, disagree with, or misunderstand the therapist.',
      },
      {
        num: 12,
        title: 'Emotional discomfort',
        description:
          'Explore how to remain present and grounded when a client expresses distress or vulnerability.',
      },
      {
        num: 13,
        title: 'Boundaries and personal expectations',
        description:
          'Practise conversations about difficulty saying no, expressing needs, or maintaining boundaries.',
      },
      {
        num: 14,
        title: 'Contradictory narratives',
        description:
          'Work with clients whose accounts or feelings appear inconsistent over the course of a conversation.',
      },
    ],
  },
  {
    num: '04',
    title: 'Continuity across sessions',
    intro: 'Practise building on earlier conversations rather than treating every session as an isolated interaction.',
    featured: true,
    scenarios: [
      {
        num: 15,
        title: 'Returning to unresolved topics',
        description:
          'Revisit concerns that were discussed but not fully explored in an earlier session.',
      },
      {
        num: 16,
        title: 'Following up on previous intentions',
        description:
          'Explore what happened after a client expressed an intention or considered a change.',
      },
      {
        num: 17,
        title: 'Recognising recurring patterns',
        description:
          'Notice themes that appear repeatedly across different conversations with the same client.',
      },
      {
        num: 18,
        title: 'Responding to new developments',
        description:
          'Explore new experiences or circumstances that have emerged since the previous session.',
      },
      {
        num: 19,
        title: 'Changing perspectives',
        description:
          'Practise understanding how a client’s thoughts or feelings may evolve over time.',
      },
      {
        num: 20,
        title: 'Maintaining therapeutic continuity',
        description:
          'Build on relevant details from previous conversations without making the client repeat their entire story.',
      },
    ],
  },
  {
    num: '05',
    title: 'Developing conversational skills',
    intro: 'Practise the fundamentals of thoughtful, responsive therapeutic conversations.',
    scenarios: [
      {
        num: 21,
        title: 'Asking open-ended questions',
        description:
          'Practise encouraging clients to explore experiences in their own words.',
      },
      {
        num: 22,
        title: 'Active listening',
        description:
          'Focus on understanding what a client communicates rather than rushing to respond.',
      },
      {
        num: 23,
        title: 'Reflecting and clarifying',
        description:
          'Practise checking understanding and reflecting important parts of what a client shares.',
      },
      {
        num: 24,
        title: 'Managing silence',
        description:
          'Become more comfortable with pauses rather than immediately filling every gap.',
      },
      {
        num: 25,
        title: 'Avoiding premature solutions',
        description:
          'Practise resisting the urge to offer advice or reassurance before understanding the concern.',
      },
      {
        num: 26,
        title: 'Responding to unexpected turns',
        description:
          'Practise adapting when a conversation moves in an unexpected direction.',
      },
    ],
  },
];
