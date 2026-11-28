export const Config = {
  DEV_MOCK: false as boolean,
  CLIENT_ID:
    "<your_client_id>",
  SCHOOL_DOMAIN: "<your_school_name>.edu.<country_TLD>",
  SCOPES: [
    "https://www.googleapis.com/auth/classroom.courses.readonly",
    "https://www.googleapis.com/auth/classroom.courseworkmaterials.readonly",
    "https://www.googleapis.com/auth/classroom.coursework.me.readonly",
    "https://www.googleapis.com/auth/classroom.rosters.readonly",
    "https://www.googleapis.com/auth/drive.readonly",
    "https://www.googleapis.com/auth/classroom.topics.readonly",
    "https://www.googleapis.com/auth/classroom.announcements.readonly", ,
    "https://www.googleapis.com/auth/drive.readonly",
    "email",
  ],
};
