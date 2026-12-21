/* eslint-disable no-plusplus */
/* eslint-disable quotes */
/* eslint-disable no-restricted-syntax */
/* eslint-disable no-loop-func */
/* eslint-disable no-await-in-loop */

import { faker } from '@faker-js/faker';
import SCOPES from '../middleware/scopeConstants';
import {
  Notification,
  NotificationUserState,
  Permission,
  RequestErrors,
  sequelize,
  User,
} from '../models';

// Define constants representing different permission scopes that can be assigned to users
const {
  SITE_ACCESS,
  ADMIN,
  READ_WRITE_REPORTS,
  READ_REPORTS,
  APPROVE_REPORTS,
  APPROVE_TTA_REQUESTS,
  BACKUP_APPROVE_TTA_REQUESTS,
} = SCOPES;

const REGIONS = Array.from({ length: 12 }, (_, index) => index + 1);
const ALL_SCOPE_IDS = Object.values(SCOPES);
// The TTA request approver (COR) scopes are left out. Each region allows only one primary
// approver (enforced by a unique index), so granting APPROVE_TTA_REQUESTS here would collide with
// real approvers in the restored data. BACKUP_APPROVE_TTA_REQUESTS is left out too, so the test
// user is not made an approver at all.
const EXCLUDED_SCOPE_IDS = [ADMIN, APPROVE_TTA_REQUESTS, BACKUP_APPROVE_TTA_REQUESTS];
const ALL_SCOPE_IDS_EXCEPT_ADMIN = ALL_SCOPE_IDS.filter(
  (scopeId) => !EXCLUDED_SCOPE_IDS.includes(scopeId)
);

/**
 * The processData script is responsible for anonymizing sensitive user data, including names,
 * emails, recipient information, grant details, and certain HTML fields. Notifications are
 * deleted rather than anonymized, since their text is stored pre-rendered with names.
 * This anonymization ensures that the resulting database, which can then be restored in
 * non-production environments, preserves existing relationships and non-personally identifiable
 * information (non-PII) data.
 */

// Arrays to hold the original real user data and the transformed anonymized user data
let realUsers = [];
let transformedUsers = [];
let realRecipients = [];

// Map of a real (normalized) email to its anonymized user, so grant program/grant specialist
// fields point at the same anonymized Users records in non-production environments
let transformedUsersByEmail = new Map();

// Grant data from HSES does not always match the casing/whitespace of emails in the Users table
const normalizeEmail = (email) => (email || '').trim().toLowerCase();

// Predefined list of users from HSES (Head Start Enterprise System) with their details such as
// name, username, user ID, and email
export const hsesUsers = [
  {
    name: 'Adam tta',
    hsesUsername: 'test.tta.adam',
    hsesUserId: '50783',
    email: 'adam.levin@adhocteam.us',
  },
  {
    name: 'Krys tta',
    hsesUsername: 'test.tta.krys',
    hsesUserId: '50491',
    email: 'krystyna@adhocteam.us',
  },
  {
    name: 'Tom tta',
    hsesUsername: 'test.tta.tom',
    hsesUserId: '56789',
    email: 'tom.meagher@adhocteam.us',
  },
  {
    name: 'Kelly tta',
    hsesUsername: 'test.tta.kelly',
    hsesUserId: '51113',
    email: 'kelly.born@adhocteam.us',
  },
  {
    name: 'Maria tta',
    hsesUsername: 'test.tta.maria',
    hsesUserId: '51298',
    email: 'maria.puhl@adhocteam.us',
  },
  {
    name: 'Nathan tta',
    hsesUsername: 'test.tta.nathan',
    hsesUserId: '51379',
    email: 'nathan.powell@adhocteam.us',
  },
  {
    name: 'Andrew tta',
    hsesUsername: 'test.tta.andrew',
    hsesUserId: '56944',
    email: 'andrew.steele@adhocteam.us',
  },
  {
    name: "C'era tta",
    hsesUsername: "test.tta.c'era",
    hsesUserId: '52075',
    email: "c'era.oliveira-norris@adhocteam.us",
  },
  {
    name: 'Crystal tta',
    hsesUsername: 'test.tta.crystal',
    hsesUserId: '52057',
    email: 'crystal.george@adhocteam.us',
  },
  {
    name: 'Matt tta',
    hsesUsername: 'test.tta.matt',
    hsesUserId: '50832',
    email: 'matt.bevilacqua@adhocteam.us',
  },
  {
    name: 'Heather tta',
    hsesUsername: 'test.tta.heather',
    hsesUserId: '52456',
    email: 'no-send_smith92@yahoo.com',
  },
  {
    name: 'Patrick tta',
    hsesUsername: 'test.tta.patrick',
    hsesUserId: '53137',
    email: 'no-send_smith94@yahoo.com',
  },
  {
    name: 'Fletcher tta',
    hsesUsername: 'test.tta.fletcher',
    hsesUserId: '55815',
    email: 'fletcher.bonds@adhocteam.us',
  },
  {
    name: 'Corinne tta',
    hsesUsername: 'test.tta.corinne',
    hsesUserId: '55228',
    email: 'corinne.aherne@adhocteam.us',
  },
  {
    name: 'Yvette tta',
    hsesUsername: 'test.tta.juanayvette',
    hsesUserId: '58238',
    email: 'no-send_smith97@yahoo.com',
  },
  {
    name: 'Nicole tta',
    hsesUsername: 'test.tta.nicole',
    hsesUserId: '58819',
    email: 'nicole.rodriguez@adhocteam.us',
  },
  {
    name: 'Marshall tta',
    hsesUsername: 'test.tta.marshall',
    hsesUserId: '58820',
    email: 'marshall.haymond@adhocteam.us',
  },
  {
    name: 'Does tta',
    hsesUsername: 'test.tta.doesnotexist',
    hsesUserId: '31337',
    email: 'does.notexist@adhocteam.us',
  },
];

// A helper function to generate a fake email address by prefixing 'no-send_' to a randomly
// generated email using the faker library
const generateFakeEmail = () => 'no-send_'.concat(faker.internet.email());

// chr(92) represents the backslash (\) character in ASCII. This prevents JavaScript from
// interfering with the escape sequences in your SQL regular expression when you pass the
// query as a string in sequelize.query.

// Function to create a PL/pgSQL function in the PostgreSQL database that processes HTML content by
// replacing words with randomly generated words
const processHtmlCreate = async () =>
  sequelize.query(/* sql */ `
  CREATE OR REPLACE FUNCTION "processHtml"(input TEXT)
  RETURNS TEXT
  LANGUAGE plpgsql AS $$
  DECLARE
    tokens TEXT[];
    i INT;
  BEGIN
    IF input IS NULL OR input = '' THEN
      RETURN input;
    END IF;

    -- Tokenize into words OR non-words, preserving separators.
    -- [[:alnum:]] = letters+digits, [^[:alnum:]] = everything else
    tokens := ARRAY(
      SELECT m[1]
      FROM regexp_matches(input, '([[:alnum:]]+|[^[:alnum:]]+)', 'g') AS m
    );

    -- Replace each "word" token with a random lorem-ish word
    FOR i IN array_lower(tokens,1)..array_upper(tokens,1) LOOP
      IF tokens[i] ~ '^[[:alnum:]]+$' THEN
        tokens[i] := (ARRAY['Lorem','ipsum','dolor','sit','amet','consectetur'])
                      [floor(random()*6 + 1)::int];
      END IF;
    END LOOP;

    RETURN array_to_string(tokens, '');
  END $$;
`);

// Function to drop the "processHtml" function from the PostgreSQL database if it exists
const processHtmlDrop = async () =>
  sequelize.query(/* sql */ `
  DROP FUNCTION IF EXISTS "processHtml"(TEXT);
`);

// Function to create a PL/pgSQL function in the PostgreSQL database that converts email addresses
// by either finding a corresponding anonymized email or generating a fake one
const convertEmailsCreate = async () =>
  sequelize.query(/* sql */ `
  CREATE OR REPLACE FUNCTION "convertEmails"(emails TEXT) RETURNS TEXT LANGUAGE plpgsql AS $$
  DECLARE
      emails_array TEXT[];
      converted_emails TEXT[];
      email TEXT;
      converted_email TEXT;
      domain TEXT;
  BEGIN
      IF emails IS NULL OR emails = '' THEN
          RETURN emails;
      END IF;

      -- Split the input emails string into an array of individual email addresses
      emails_array := string_to_array(emails, ', ');

      -- Initialize the array to store the converted (anonymized) emails
      converted_emails := ARRAY[]::TEXT[];

      -- Iterate through each email in the array
      FOREACH email IN ARRAY emails_array LOOP
          -- Try to find a corresponding anonymized email from the ZALUsers table within the last 30 minutes and with the current transaction ID
          SELECT zu.new_row_data ->> 'email'
          INTO converted_email
          FROM "ZALUsers" zu
          WHERE zu.old_row_data ->> 'email' = email
          AND zu.dml_timestamp >= NOW() - INTERVAL '30 minutes'
          AND zu.dml_txid = lpad(txid_current()::text, 32, '0')::uuid;

          -- If a converted email is found, add it to the array
          IF converted_email IS NOT NULL AND converted_email <> '' THEN
              converted_emails := array_append(converted_emails, converted_email);
          ELSE
              -- If no converted email is found, generate a fake email address
              IF email LIKE '%@%' THEN
                  -- Extract the domain from the email
                  domain := SPLIT_PART(email, '@', 2);

                  -- Generate the fake email using the md5 hash of the original username and a random domain from the Users table
                  converted_email := 'no-send_' || md5(SPLIT_PART(email, '@', 1)) || '@' || (
                      SELECT email_domain FROM (
                          SELECT SPLIT_PART(e.email, '@', 2) AS email_domain
                          FROM "Users" e
                          WHERE NULLIF(TRIM(SPLIT_PART(e.email, '@', 2)), '') IS NOT NULL
                          ORDER BY RANDOM()
                          LIMIT 1
                      ) AS random_domain
                  );

                  -- Add the generated fake email to the array
                  converted_emails := array_append(converted_emails, converted_email);
              ELSE
                  -- If the email is not valid, add an empty string to the array
                  converted_emails := array_append(converted_emails, '');
              END IF;
          END IF;
      END LOOP;

      -- Return the array of converted emails as a comma-separated string
      RETURN array_to_string(converted_emails, ', ');
  END $$;
`);

// Function to drop the "convertEmails" function from the PostgreSQL database if it exists
const convertEmailsDrop = async () =>
  sequelize.query(/* sql */ `
  DROP FUNCTION IF EXISTS "convertEmails"(TEXT);
`);

// Function to convert a user's name and email to anonymized data, ensuring consistent
// anonymization across the dataset
export const convertName = (name, email) => {
  if (!name) {
    return { name, email };
  }
  const additionalId = 99999; // Arbitrary ID base to use for people not found in the Users table
  const normalizedEmail = normalizeEmail(email);

  // If this email belongs to a hub user (or was already converted), reuse that identity
  const foundTransformedUser = normalizedEmail && transformedUsersByEmail.get(normalizedEmail);
  if (foundTransformedUser) {
    return foundTransformedUser;
  }

  // Otherwise create a fake identity, cached per email so the same person stays consistent
  // across grants
  const fakeUser = {
    id: additionalId + transformedUsersByEmail.size + 1,
    name: faker.person.fullName(), // Generate a fake name
    email: normalizedEmail ? generateFakeEmail() : email,
  };
  if (normalizedEmail) {
    transformedUsersByEmail.set(normalizedEmail, fakeUser);
  }
  return fakeUser;
};

const convertUserNameCreate = async () =>
  sequelize.query(/* sql */ `
CREATE OR REPLACE FUNCTION "convertUserName"(user_name TEXT, user_id INT) 
RETURNS TEXT LANGUAGE plpgsql AS $$
DECLARE
    transformed_name TEXT;
BEGIN
    IF user_name IS NULL THEN
        RETURN 'Unknown Name';
    END IF;

    -- Remove leading and trailing whitespace from the user name
    user_name := trim(user_name);

    -- Perform the conversion using the provided SQL logic
    SELECT zul.new_row_data ->> 'name'
    INTO transformed_name
    FROM "ZALUsers" zul
    JOIN "Users" u ON zul.data_id = u.id
    WHERE u.name = user_name
    AND zul.dml_timestamp >= NOW() - INTERVAL '30 minutes'
    AND zul.dml_txid = lpad(txid_current()::text, 32, chr(48))::uuid;

    -- Handle cases where no match was found and assign default value
    IF transformed_name IS NULL THEN
        SELECT zul.new_row_data ->> 'name'
        INTO transformed_name
        FROM "ZALUsers" zul
        JOIN "Users" u ON zul.data_id = u.id
        WHERE u.id = user_id
        AND zul.dml_timestamp >= NOW() - INTERVAL '30 minutes'
        AND zul.dml_txid = lpad(txid_current()::text, 32, chr(48))::uuid;
    END IF;

    -- Handle cases where no match was found and assign default value
    IF transformed_name IS NULL THEN
        transformed_name := 'Unknown Name';
    END IF;

    RETURN transformed_name;
END $$;

`);

const convertUserNameDrop = async () =>
  sequelize.query(/* sql */ `
  DROP FUNCTION IF EXISTS "convertUserName"(TEXT, INT);
`);

// Function to create a PL/pgSQL function in the PostgreSQL database that converts recipient names
// and grant numbers to anonymized data
const convertRecipientNameAndNumberCreate = async () =>
  sequelize.query(/* sql */ `
  CREATE OR REPLACE FUNCTION "convertRecipientNameAndNumber"(recipients_grants TEXT) RETURNS TEXT LANGUAGE plpgsql AS $$
  DECLARE
      recipient_grants_array TEXT[];
      converted_recipients_grants TEXT[];
      recipient_grant TEXT;
      grant_number TEXT;  -- Renamed from 'grant' to 'grant_number'
      transformed_recipient_name TEXT;
      transformed_grant_number TEXT;
  BEGIN
      IF recipients_grants IS NULL THEN
          RETURN recipients_grants;
      END IF;

      -- Split the recipients_grants string into an array of recipient-grant pairs
      recipient_grants_array := string_to_array(recipients_grants, chr(92) || 'n');

      -- Initialize the array to store the converted recipient-grant pairs
      converted_recipients_grants := ARRAY[]::TEXT[];

      -- Iterate through each recipient-grant pair
      FOREACH recipient_grant IN ARRAY recipient_grants_array LOOP
          -- Extract the grant number from the pair
          grant_number := split_part(recipient_grant, '|', 2);

          -- Remove leading and trailing whitespace from the grant number
          grant_number := trim(grant_number);

          -- Perform the conversion using the provided SQL logic
          SELECT zgr.new_row_data ->> 'number', r.name
          INTO transformed_grant_number, transformed_recipient_name
          FROM "ZALGrants" zgr
          JOIN "Grants" gr ON zgr.data_id = gr.id
          JOIN "Recipients" r ON gr."recipientId" = r.id
          WHERE zgr.old_row_data ->> 'number' = grant_number
          AND zgr.dml_timestamp >= NOW() - INTERVAL '30 minutes'
          AND zgr.dml_txid = lpad(txid_current()::text, 32, chr(48))::uuid;  -- Use chr(48) for '0'

          -- Handle cases where no match was found and assign default values
          IF transformed_grant_number IS NULL THEN
              transformed_grant_number := 'UnknownGrant';
          END IF;
          IF transformed_recipient_name IS NULL THEN
              transformed_recipient_name := 'Unknown Recipient';
          END IF;

          -- Construct the converted recipient-grant pair and add it to the array
          converted_recipients_grants := array_append(
              converted_recipients_grants,
              transformed_recipient_name || ' | ' || transformed_grant_number
          );
      END LOOP;

      -- Return the converted recipient-grant pairs as a string
      RETURN array_to_string(converted_recipients_grants, chr(92) || 'n');
  END $$;
`);

// Function to drop the "convertRecipientNameAndNumber" function from the PostgreSQL
// database if it exists
const convertRecipientNameAndNumberDrop = async () =>
  sequelize.query(/* sql */ `
  DROP FUNCTION IF EXISTS "convertRecipientNameAndNumber"(TEXT);
`);

export const convertGrantNumberCreate = async () =>
  sequelize.query(/* sql */ `
  CREATE OR REPLACE FUNCTION "convertGrantNumber"(grant_number TEXT, grant_id INT) 
  RETURNS TEXT LANGUAGE plpgsql AS $$
  DECLARE
      transformed_grant_number TEXT;
  BEGIN
      IF grant_number IS NULL THEN
          RETURN 'UnknownGrant';
      END IF;

      -- Remove leading and trailing whitespace from the grant number
      grant_number := trim(grant_number);

      -- Perform the conversion using the provided SQL logic
      SELECT zgr.new_row_data ->> 'number'
      INTO transformed_grant_number
      FROM "ZALGrants" zgr
      JOIN "Grants" gr ON zgr.data_id = gr.id
      WHERE zgr.old_row_data ->> 'number' = grant_number
      AND zgr.dml_timestamp >= NOW() - INTERVAL '30 minutes'
      AND zgr.dml_txid = lpad(txid_current()::text, 32, chr(48))::uuid;

      -- Handle cases where no match was found and assign default value
       IF transformed_grant_number IS NULL THEN
         SELECT zgr.new_row_data ->> 'number'
         INTO transformed_grant_number
         FROM "ZALGrants" zgr
         JOIN "Grants" gr ON zgr.data_id = gr.id
         WHERE gr.id = grant_id
         AND zgr.dml_timestamp >= NOW() - INTERVAL '30 minutes'
         AND zgr.dml_txid = lpad(txid_current()::text, 32, chr(48))::uuid;
       END IF;

      -- Handle cases where no match was found and assign default value
      IF transformed_grant_number IS NULL THEN
          transformed_grant_number := 'UnknownGrant';
      END IF;

      RETURN transformed_grant_number;
  END $$;
`);

export const convertGrantNumberDrop = async () =>
  sequelize.query(/* sql */ `
  DROP FUNCTION IF EXISTS "convertGrantNumber"(TEXT, INT);
`);

const convertRecipientNameCreate = async () =>
  sequelize.query(/* sql */ `
  CREATE OR REPLACE FUNCTION "convertRecipientName"(recipient_name TEXT, grant_id INT) 
  RETURNS TEXT LANGUAGE plpgsql AS $$
  DECLARE
      transformed_recipient_name TEXT;
  BEGIN
      IF recipient_name IS NULL THEN
          RETURN 'Unknown Recipient';
      END IF;

      -- Remove leading and trailing whitespace from the recipient name
      recipient_name := trim(recipient_name);

      -- Perform the conversion using the provided SQL logic
      SELECT zrec.new_row_data ->> 'name'
      INTO transformed_recipient_name
      FROM "ZALRecipients" zrec
      JOIN "Recipients" r ON zrec.data_id = r.id
      WHERE r.name = recipient_name
      AND zrec.dml_timestamp >= NOW() - INTERVAL '30 minutes'
      AND zrec.dml_txid = lpad(txid_current()::text, 32, chr(48))::uuid;

       -- Handle cases where no match was found and assign default value
       IF transformed_recipient_name IS NULL THEN
          SELECT zrec.new_row_data ->> 'name'
          INTO transformed_recipient_name
          FROM "ZALRecipients" zrec
          JOIN "Grants" gr ON zrec.data_id = gr."recipientId"
          WHERE gr.id = grant_id
          AND zrec.dml_timestamp >= NOW() - INTERVAL '30 minutes'
          AND zrec.dml_txid = lpad(txid_current()::text, 32, chr(48))::uuid;
      END IF;

      -- Handle cases where no match was found and assign default value
      IF transformed_recipient_name IS NULL THEN
          transformed_recipient_name := 'Unknown Recipient';
      END IF;

      RETURN transformed_recipient_name;
  END $$;
`);

const convertRecipientNameDrop = async () =>
  sequelize.query(/* sql */ `
  DROP FUNCTION IF EXISTS "convertRecipientName"(TEXT, INT);
`);

// Function to anonymize user data by replacing names, emails, and other details with generated
// fake data
export const hideUsers = async (userIds) => {
  // Prepare the WHERE clause for the query based on the provided user IDs, if any
  const ids = userIds || null;
  const whereClause = ids ? `AND "id" IN (${ids.join(', ')})` : '';

  // Query the database to retrieve real user data based on the WHERE clause
  [realUsers] = await sequelize.query(/* sql */ `
    SELECT "id", "email", "name"
    FROM "Users" --test
    WHERE 1 = 1
    ${whereClause};
  `);

  const usedHsesUsernames = new Set();
  const usedEmails = new Set();

  // Generate anonymized data for each user
  const fakeData = realUsers.map((user) => {
    let hsesUsername;
    let email;

    // Ensure that the generated HSES username is unique
    do {
      hsesUsername = faker.internet.email();
    } while (usedHsesUsernames.has(hsesUsername));
    usedHsesUsernames.add(hsesUsername);

    // Ensure that the generated email is unique
    do {
      email = `no-send_${faker.internet.email()}`;
    } while (usedEmails.has(email));
    usedEmails.add(email);

    return {
      id: user.id,
      hsesUsername,
      email,
      // Generate a fake phone number
      phoneNumber: faker.phone.number(),
      // Generate a fake name and remove any single quotes
      name: faker.person.fullName().replace(/'/g, ''),
    };
  });

  // Update the Users table in the database with the anonymized data using a Common Table
  // Expression (CTE)
  await sequelize.query(
    /* sql */ `
    WITH fake_data AS (
      SELECT
        jsonb_array_elements(:fakeDataJSON::jsonb) AS data
    )
    UPDATE "Users"
    SET
      "hsesUsername" = data->>'hsesUsername',
      "email" = data->>'email',
      "phoneNumber" = data->>'phoneNumber',
      "name" = data->>'name'
    FROM fake_data
    WHERE "Users"."id" = (data->>'id')::int
    ${whereClause};
  `,
    {
      replacements: { fakeDataJSON: JSON.stringify(fakeData) },
    }
  );

  // Retrieve the transformed (anonymized) user data from the Users table for further processing
  [transformedUsers] = await sequelize.query(/* sql */ `
    SELECT "id", "email", "name"
    FROM "Users" -- test 2
    WHERE 1 = 1
    ${whereClause};
  `);

  const transformedUsersById = new Map(transformedUsers.map((user) => [user.id, user]));
  transformedUsersByEmail = new Map();
  realUsers.forEach((user) => {
    const normalizedEmail = normalizeEmail(user.email);
    const transformedUser = transformedUsersById.get(user.id);
    if (normalizedEmail && transformedUser && !transformedUsersByEmail.has(normalizedEmail)) {
      transformedUsersByEmail.set(normalizedEmail, transformedUser);
    }
  });
};

// Function to repoint grant program/grant specialist fields from one (anonymized) email to a
// user's new name and email, keeping grants linked to users whose details change after
// hideRecipientsGrants has run
const repointGrantSpecialists = async (fromEmail, { name, email }) => {
  if (!fromEmail) {
    return;
  }
  await sequelize.query(
    /* sql */ `
    UPDATE "Grants"
    SET "programSpecialistName" = :name, "programSpecialistEmail" = :email
    WHERE LOWER("programSpecialistEmail") = LOWER(:fromEmail);

    UPDATE "Grants"
    SET "grantSpecialistName" = :name, "grantSpecialistEmail" = :email
    WHERE LOWER("grantSpecialistEmail") = LOWER(:fromEmail);
  `,
    { replacements: { fromEmail, name, email } }
  );
};

// Function to anonymize recipient and grant data by replacing names and grant numbers with
// generated fake data
export const hideRecipientsGrants = async (recipientsGrants) => {
  // Parse the recipientsGrants input string into arrays of recipients and grants
  const recipientsArray = recipientsGrants
    ? recipientsGrants.split('\n').map((el) => el.split('|')[0].trim())
    : null;
  const grantsArray =
    recipientsArray && recipientsArray.length > 1
      ? recipientsGrants.split('\n').map((el) => el.split('|')[1].trim())
      : null;
  const recipientWhere = recipientsArray
    ? `WHERE "name" ILIKE ANY(ARRAY[${recipientsArray.map((r) => `'${r}'`).join(', ')}])`
    : '';
  const grantWhere = grantsArray
    ? `WHERE "number" ILIKE ANY(ARRAY[${grantsArray.map((g) => `'${g}'`).join(', ')}])`
    : '';

  // Query the database to retrieve real recipient data based on the WHERE clause
  [realRecipients] = await sequelize.query(/* sql */ `
    SELECT "id", "name"
    FROM "Recipients"
    ${recipientWhere};
  `);

  // Generate anonymized data for each recipient
  const fakeRecipientData = realRecipients.map((recipient) => ({
    id: recipient.id,
    // Generate a fake company name and remove any single quotes
    name: faker.company.name().replace(/'/g, ''),
  }));

  // Query the database to retrieve real grant data based on the WHERE clause
  const [grants] = await sequelize.query(/* sql */ `
    SELECT "id", "number", "programSpecialistName", "programSpecialistEmail", "grantSpecialistName", "grantSpecialistEmail"
    FROM "Grants"
    ${grantWhere};
  `);

  // Generate anonymized data for each grant
  const fakeGrantData = grants.map((grant) => {
    // Anonymize the program specialist's name and email
    const programSpecialist = convertName(
      grant.programSpecialistName,
      grant.programSpecialistEmail
    );
    // Anonymize the grant specialist's name and email
    const grantSpecialist = convertName(grant.grantSpecialistName, grant.grantSpecialistEmail);
    // Generate a new grant number with preserved region digits,
    // a random animal type, and the original trailing ID
    const regionPrefixMatch = grant.number ? grant.number.match(/^\d{2}/) : null;
    const regionPrefix = regionPrefixMatch ? regionPrefixMatch[0] : '00';
    const trailingNumber = grant.id;
    const newGrantNumber = `${regionPrefix}${faker.animal.type()}0${trailingNumber}`;
    return {
      id: grant.id,
      number: newGrantNumber,
      programSpecialistName: programSpecialist.name,
      programSpecialistEmail: programSpecialist.email,
      grantSpecialistName: grantSpecialist.name,
      grantSpecialistEmail: grantSpecialist.email,
    };
  });

  // Convert the anonymized recipient and grant data into JSON strings for SQL processing
  const fakeRecipientDataJSON = JSON.stringify(fakeRecipientData);
  const fakeGrantDataJSON = JSON.stringify(fakeGrantData);

  // Update the Recipients table in the database with the anonymized recipient data using a Common
  // Table Expression (CTE)
  await sequelize.query(
    /* sql */ `
    WITH fake_recipients AS (
      SELECT
        jsonb_array_elements(:fakeRecipientDataJSON::jsonb) AS data
    )
    UPDATE "Recipients"
    SET
      "name" = data->>'name'
    FROM fake_recipients
    WHERE "Recipients"."id" = (data->>'id')::int;
  `,
    { replacements: { fakeRecipientDataJSON } }
  );

  // Update the Grants table in the database with the anonymized grant data using a Common Table
  // Expression (CTE)
  await sequelize.query(
    /* sql */ `
    WITH fake_grants AS (
      SELECT
        jsonb_array_elements(:fakeGrantDataJSON::jsonb) AS data
    )
    UPDATE "Grants"
    SET
      "number" = data->>'number',
      "programSpecialistName" = data->>'programSpecialistName',
      "programSpecialistEmail" = data->>'programSpecialistEmail',
      "grantSpecialistName" = data->>'grantSpecialistName',
      "grantSpecialistEmail" = data->>'grantSpecialistEmail'
    FROM fake_grants
    WHERE "Grants"."id" = (data->>'id')::int;
  `,
    { replacements: { fakeGrantDataJSON } }
  );

  // Bulk update related tables MonitoringReviewGrantee, MonitoringClassSummary, and
  // GrantNumberLink with the new anonymized grant numbers
  await sequelize.query(/* sql */ `
    -- 1. Disable the foreign key constraints temporarily to allow data modification
    ALTER TABLE "MonitoringReviewGrantees" DROP CONSTRAINT "MonitoringReviewGrantees_grantNumber_fkey";
    ALTER TABLE "MonitoringClassSummaries" DROP CONSTRAINT "MonitoringClassSummaries_grantNumber_fkey";

    -- 2. Perform the data modifications
    -- Update MonitoringReviewGrantee table with new grant numbers
    UPDATE "MonitoringReviewGrantees" mrg
    SET "grantNumber" = gr.number
    FROM "GrantNumberLinks" gnl
    JOIN "Grants" gr ON gnl."grantId" = gr.id
    AND gnl."grantNumber" != gr.number
    WHERE mrg."grantNumber" = gnl."grantNumber";

    -- Update MonitoringClassSummary table with new grant numbers
    UPDATE "MonitoringClassSummaries" mcs
    SET "grantNumber" = gr.number
    FROM "GrantNumberLinks" gnl
    JOIN "Grants" gr ON gnl."grantId" = gr.id
    AND gnl."grantNumber" != gr.number
    WHERE mcs."grantNumber" = gnl."grantNumber";

    -- Update GrantNumberLink table to reflect the new grant numbers
    UPDATE "GrantNumberLinks" gnl
    SET "grantNumber" = gr.number
    FROM "Grants" gr
    WHERE gnl."grantId" = gr.id
    AND gnl."grantNumber" != gr.number;

    -- 3. Re-add the foreign key constraints with NOT VALID to allow revalidation later
    ALTER TABLE "MonitoringReviewGrantees" ADD CONSTRAINT "MonitoringReviewGrantees_grantNumber_fkey"
    FOREIGN KEY ("grantNumber") REFERENCES "GrantNumberLinks"("grantNumber") NOT VALID;

    ALTER TABLE "MonitoringClassSummaries" ADD CONSTRAINT "MonitoringClassSummaries_grantNumber_fkey"
    FOREIGN KEY ("grantNumber") REFERENCES "GrantNumberLinks"("grantNumber") NOT VALID;

    -- 4. Revalidate the foreign key constraints to ensure data integrity
    ALTER TABLE "MonitoringReviewGrantees" VALIDATE CONSTRAINT "MonitoringReviewGrantees_grantNumber_fkey";
    ALTER TABLE "MonitoringClassSummaries" VALIDATE CONSTRAINT "MonitoringClassSummaries_grantNumber_fkey";
  `);
};

// Function to anonymize recipient program staff imported from HSES. Names and emails are
// replaced with fake values; prefix, title, role and the grant/program links are kept so the
// data stays realistic. The same real person (matched by email, or by name when there is no
// email) gets the same fake identity on every row, so personnel history still lines up.
export const hideProgramPersonnel = async () => {
  const [realPersonnel] = await sequelize.query(/* sql */ `
    SELECT "id", "grantId", "firstName", "lastName", "email"
    FROM "ProgramPersonnel";
  `);

  // Group rows that belong to the same person: rows that share an email, rows on the same grant
  // that share a name (a changed or missing email), and rows without an email whose name matches
  // exactly one person with an email. Unrelated people with the same name on other grants stay
  // apart, since they only meet through a name that matches more than one person. Rows missing a
  // first or last name are matched by email only.
  const parent = new Map(realPersonnel.map(({ id }) => [id, id]));
  const find = (id) => {
    let root = id;
    while (parent.get(root) !== root) {
      root = parent.get(root);
    }
    parent.set(id, root);
    return root;
  };
  const union = (a, b) => {
    const rootA = find(a);
    const rootB = find(b);
    if (rootA !== rootB) {
      parent.set(rootB, rootA);
    }
  };
  // Only a full name (first and last) is used to match rows; a lone first or last name is too
  // likely to be shared by unrelated staff on one grant. Emails still match on their own
  const personName = (person) => {
    const firstName = (person.firstName || '').trim();
    const lastName = (person.lastName || '').trim();
    if (!firstName || !lastName) return '';
    return `${firstName} ${lastName}`.replace(/\s+/g, ' ').toLowerCase();
  };
  const unionByKey = (keyOf) => {
    const firstIdByKey = new Map();
    realPersonnel.forEach((person) => {
      const key = keyOf(person);
      if (!key) return;
      if (firstIdByKey.has(key)) {
        union(firstIdByKey.get(key), person.id);
      } else {
        firstIdByKey.set(key, person.id);
      }
    });
  };
  unionByKey((person) => normalizeEmail(person.email));
  unionByKey((person) => personName(person) && `${person.grantId}|${personName(person)}`);

  const emailedRootsByName = new Map();
  realPersonnel.forEach((person) => {
    const name = personName(person);
    if (!name || !normalizeEmail(person.email)) return;
    if (!emailedRootsByName.has(name)) emailedRootsByName.set(name, new Set());
    emailedRootsByName.get(name).add(find(person.id));
  });
  realPersonnel.forEach((person) => {
    const name = personName(person);
    if (!name || normalizeEmail(person.email)) return;
    const roots = emailedRootsByName.get(name);
    if (roots && roots.size === 1) {
      union([...roots][0], person.id);
    }
  });

  const fakeIdentities = new Map();
  const fakeData = realPersonnel.map((person) => {
    const root = find(person.id);
    let identity = fakeIdentities.get(root);
    if (!identity) {
      const firstName = faker.person.firstName();
      const lastName = faker.person.lastName();
      identity = {
        firstName,
        lastName,
        email: `no-send_${faker.internet.email({ firstName, lastName })}`,
      };
      fakeIdentities.set(root, identity);
    }

    // Keep empty fields empty, so the anonymized data has the same gaps as the real data
    return {
      id: person.id,
      firstName: person.firstName ? identity.firstName : person.firstName,
      lastName: person.lastName ? identity.lastName : person.lastName,
      email: person.email ? identity.email : person.email,
    };
  });

  if (!fakeData.length) {
    return;
  }

  await sequelize.query(
    /* sql */ `
    WITH fake_data AS (
      SELECT
        jsonb_array_elements(:fakeDataJSON::jsonb) AS data
    )
    UPDATE "ProgramPersonnel"
    SET
      "firstName" = data->>'firstName',
      "lastName" = data->>'lastName',
      "suffix" = NULL,
      "email" = data->>'email'
    FROM fake_data
    WHERE "ProgramPersonnel"."id" = (data->>'id')::int;
  `,
    { replacements: { fakeDataJSON: JSON.stringify(fakeData) } }
  );
};

// Keys of the mailer's send result (MailerLogs.result) that hold no addresses or message content.
// Everything else (accepted, rejected, envelope, originalMessage, preferences, response) is dropped
export const KEPT_MAILER_RESULT_KEYS = [
  'messageId',
  'messageTime',
  'messageSize',
  'envelopeTime',
  'responseCode',
  'code',
  'command',
  'errno',
  'syscall',
];

// Subject of the current recipient report approved template, which has no names. Older versions of
// that template started with the recipients' names
const RECIPIENT_REPORT_APPROVED_SUBJECT = 'Activity Report approved in TTA Hub';

// Function to anonymize the email log. Recipient addresses become the recipient's final hub user
// email, so lookups by user email (such as the monitoring digest's last sent date) still work;
// other addresses get a fake no-send_ address. Names in "Approved by" and "Changes requested by"
// subjects become the user's final name, and old recipient report approved subjects, which held
// recipient names, are replaced. Must run after hideUsers and bootstrapUsers.
export const hideMailerLogs = async () => {
  const [finalUsers] = await sequelize.query(/* sql */ `
    SELECT "id", "email", "name" FROM "Users";
  `);
  const finalUsersById = new Map(finalUsers.map((user) => [user.id, user]));

  // People who are not hub users (such as grant specialists) keep the identity convertName gave them
  const emailMap = {};
  transformedUsersByEmail.forEach((user, oldEmail) => {
    emailMap[oldEmail] = user.email;
  });
  const nameMap = {};
  realUsers.forEach((user) => {
    const finalUser = finalUsersById.get(user.id);
    if (!finalUser) return;
    const oldEmail = normalizeEmail(user.email);
    if (oldEmail && finalUser.email) {
      emailMap[oldEmail] = finalUser.email;
    }
    if (user.name && finalUser.name) {
      nameMap[user.name.trim()] = finalUser.name;
    }
  });

  await sequelize.query(
    /* sql */ `
    WITH email_map AS (
      SELECT key AS old_email, value AS new_email
      FROM jsonb_each_text(:emailMapJSON::jsonb)
    ),
    converted AS (
      SELECT
        ml.id,
        array_agg(
          CASE
            WHEN em.new_email IS NOT NULL THEN em.new_email
            WHEN NULLIF(TRIM(t.email), '') IS NULL
              OR t.email LIKE 'no-send!_%' ESCAPE '!' THEN t.email
            ELSE 'no-send_' || md5(LOWER(TRIM(t.email))) || '@example.com'
          END
          ORDER BY t.ord
        ) AS "emailTo"
      FROM "MailerLogs" ml
      CROSS JOIN LATERAL unnest(ml."emailTo") WITH ORDINALITY AS t(email, ord)
      LEFT JOIN email_map em ON em.old_email = LOWER(TRIM(t.email))
      GROUP BY ml.id
    )
    UPDATE "MailerLogs" ml
    SET "emailTo" = converted."emailTo"
    FROM converted
    WHERE ml.id = converted.id;

    WITH name_map AS (
      SELECT key AS old_name, value AS new_name
      FROM jsonb_each_text(:nameMapJSON::jsonb)
    ),
    subjects AS (
      SELECT
        id,
        substring(subject from '^(.*: (?:Approved|Changes requested) by )') AS prefix,
        TRIM(substring(subject from ': (?:Approved|Changes requested) by (.*)$')) AS old_name
      FROM "MailerLogs"
      WHERE subject ~ ': (Approved|Changes requested) by '
    )
    UPDATE "MailerLogs" ml
    SET subject = LEFT(subjects.prefix || COALESCE(nm.new_name, 'Unknown Name'), 255)
    FROM subjects
    LEFT JOIN name_map nm ON nm.old_name = subjects.old_name
    WHERE ml.id = subjects.id;

    -- Keep subjects from the current template; replace the rest, including truncated ones
    UPDATE "MailerLogs"
    SET subject = :recipientReportApprovedSubject
    WHERE action = 'recipientReportApproved'
      AND subject !~ '^Activity Report [^ ]+: Approved$'
      AND subject <> :recipientReportApprovedSubject;

    UPDATE "MailerLogs" ml
    SET result = CASE
      WHEN json_typeof(ml.result) = 'object' THEN (
        SELECT COALESCE(json_object_agg(r.key, r.value), '{}'::json)
        FROM json_each(ml.result) r
        WHERE r.key IN (:keptResultKeys)
      )
      ELSE NULL
    END
    WHERE ml.result IS NOT NULL;
  `,
    {
      replacements: {
        emailMapJSON: JSON.stringify(emailMap),
        nameMapJSON: JSON.stringify(nameMap),
        keptResultKeys: KEPT_MAILER_RESULT_KEYS,
        recipientReportApprovedSubject: RECIPIENT_REPORT_APPROVED_SUBJECT,
      },
    }
  );
};

// Placeholder text for communication log notes. Fixed text, rather than processHtml, so names in
// any script are replaced whatever the database locale, and rich text notes stay valid HTML
const COMMUNICATION_NOTE_PLACEHOLDER = 'Lorem ipsum dolor sit amet.';
const COMMUNICATION_NOTES_HTML_PLACEHOLDER = `<p>${COMMUNICATION_NOTE_PLACEHOLDER}</p>`;

// Function to anonymize communication logs, whose data JSON holds free text notes and copies of
// user names. Nonempty notes are replaced with placeholder text; the author and other staff names
// are replaced with the matching user's final (anonymized) name. Must run after hideUsers and
// bootstrapUsers.
export const processCommunicationLogs = async () =>
  sequelize.query(
    /* sql */ `
  UPDATE "CommunicationLogs"
  SET data = jsonb_set(data, '{notes}', to_jsonb(:notesHtml::text))
  WHERE jsonb_typeof(data->'notes') = 'string' AND data->>'notes' <> '';

  UPDATE "CommunicationLogs"
  SET data = jsonb_set(data, '{note}', to_jsonb(:note::text))
  WHERE jsonb_typeof(data->'note') = 'string' AND data->>'note' <> '';

  UPDATE "CommunicationLogs"
  SET data = jsonb_set(data, '{recipientNextSteps}', (
    SELECT COALESCE(jsonb_agg(
      CASE
        WHEN jsonb_typeof(step->'note') = 'string' AND step->>'note' <> ''
          THEN jsonb_set(step, '{note}', to_jsonb(:note::text))
        ELSE step
      END
      ORDER BY ord
    ), '[]'::jsonb)
    FROM jsonb_array_elements(data->'recipientNextSteps') WITH ORDINALITY AS t(step, ord)
  ))
  WHERE jsonb_typeof(data->'recipientNextSteps') = 'array';

  UPDATE "CommunicationLogs"
  SET data = jsonb_set(data, '{specialistNextSteps}', (
    SELECT COALESCE(jsonb_agg(
      CASE
        WHEN jsonb_typeof(step->'note') = 'string' AND step->>'note' <> ''
          THEN jsonb_set(step, '{note}', to_jsonb(:note::text))
        ELSE step
      END
      ORDER BY ord
    ), '[]'::jsonb)
    FROM jsonb_array_elements(data->'specialistNextSteps') WITH ORDINALITY AS t(step, ord)
  ))
  WHERE jsonb_typeof(data->'specialistNextSteps') = 'array';

  -- The author's name can be stored as authorName, author.name or author.label
  WITH authors AS (
    SELECT cl.id, to_jsonb(COALESCE(u.name, 'Unknown Name')) AS name
    FROM "CommunicationLogs" cl
    LEFT JOIN "Users" u ON u.id = cl."userId"
    WHERE cl.data->>'authorName' IS NOT NULL
      OR (
        jsonb_typeof(cl.data->'author') = 'object'
        AND (cl.data->'author'->>'name' IS NOT NULL OR cl.data->'author'->>'label' IS NOT NULL)
      )
  )
  UPDATE "CommunicationLogs" cl
  SET data = cl.data
    || CASE WHEN cl.data->>'authorName' IS NOT NULL
      THEN jsonb_build_object('authorName', authors.name) ELSE '{}'::jsonb END
    || CASE WHEN jsonb_typeof(cl.data->'author') = 'object'
      THEN jsonb_build_object('author', cl.data->'author'
        || CASE WHEN cl.data->'author'->>'name' IS NOT NULL
          THEN jsonb_build_object('name', authors.name) ELSE '{}'::jsonb END
        || CASE WHEN cl.data->'author'->>'label' IS NOT NULL
          THEN jsonb_build_object('label', authors.name) ELSE '{}'::jsonb END)
      ELSE '{}'::jsonb END
  FROM authors
  WHERE cl.id = authors.id;

  UPDATE "CommunicationLogs"
  SET data = jsonb_set(data, '{otherStaff}', (
    SELECT COALESCE(jsonb_agg(
      CASE
        WHEN jsonb_typeof(staff) = 'object' AND staff->>'label' IS NOT NULL THEN jsonb_set(
          staff,
          '{label}',
          to_jsonb(COALESCE(
            CASE
              WHEN staff->>'value' ~ '^[0-9]{1,9}$'
                THEN (SELECT u.name FROM "Users" u WHERE u.id = (staff->>'value')::int)
            END,
            'Unknown Name'
          ))
        )
        ELSE staff
      END
      ORDER BY ord
    ), '[]'::jsonb)
    FROM jsonb_array_elements(data->'otherStaff') WITH ORDINALITY AS t(staff, ord)
  ))
  WHERE jsonb_typeof(data->'otherStaff') = 'array';
`,
    {
      replacements: {
        notesHtml: COMMUNICATION_NOTES_HTML_PLACEHOLDER,
        note: COMMUNICATION_NOTE_PLACEHOLDER,
      },
    }
  );

// Function to generate a set of permissions for a user based on their user ID and predefined
// permission scopes
const givePermissions = (id) => {
  const permissionsArray = [
    {
      userId: id,
      scopeId: SITE_ACCESS,
      regionId: 14,
    },
    {
      userId: id,
      regionId: 14,
      scopeId: ADMIN,
    },
    {
      userId: id,
      regionId: 1,
      scopeId: READ_WRITE_REPORTS,
    },
    {
      userId: id,
      regionId: 1,
      scopeId: APPROVE_REPORTS,
    },
  ];

  // Loop to generate READ_REPORTS permissions for regions 1 through 12
  for (let region = 1; region < 13; region++) {
    permissionsArray.push({
      userId: id,
      regionId: region,
      scopeId: READ_REPORTS,
    });
  }

  return permissionsArray;
};

const giveAllPermissionsExceptAdmin = (id) =>
  ALL_SCOPE_IDS_EXCEPT_ADMIN.flatMap((scopeId) =>
    REGIONS.map((regionId) => ({
      userId: id,
      scopeId,
      regionId,
    }))
  );

// Function to bootstrap HSES users into the system by either creating or updating them, and
// assigning appropriate permissions
export const bootstrapUsers = async () => {
  const userPromises = [];
  for await (const hsesUser of hsesUsers) {
    const user = await User.findOne({ where: { hsesUserId: hsesUser.hsesUserId } });
    let id;
    const newUser = {
      ...hsesUser,
      homeRegionId: 14,
      role: sequelize.literal('ARRAY[\'Central Office\']::"enum_Users_role"[]'),
      hsesAuthorities: ['ROLE_FEDERAL'],
      lastLogin: new Date(),
    };
    if (user) {
      id = user.id;
      // Keep grants that list this user as a specialist pointing at their updated details
      userPromises.push(repointGrantSpecialists(user.email, hsesUser));
      // If the user already exists, update their details
      userPromises.push(user.update(newUser, { individualHooks: true }));
      // Assign permissions to the user
      for (const permission of hsesUser.hsesUsername === 'test.tta.patrick'
        ? giveAllPermissionsExceptAdmin(id)
        : givePermissions(id)) {
        userPromises.push(Permission.findOrCreate({ where: permission }));
      }
    } else {
      // If the user does not exist, create a new user
      const createdUser = await User.create(newUser);
      if (createdUser) {
        // Assign permissions to the newly created user
        for (const permission of hsesUser.hsesUsername === 'test.tta.patrick'
          ? giveAllPermissionsExceptAdmin(createdUser.id)
          : givePermissions(createdUser.id)) {
          userPromises.push(Permission.findOrCreate({ where: permission }));
        }
      }
    }

    await Promise.all(userPromises);
  }
};

// Audit tables that hold audit configuration rather than audited row data, so they are kept
export const KEPT_AUDIT_TABLES = ['ZALDDL', 'ZALZADescriptor', 'ZALZAFilter'];

// Function to truncate audit tables in the database while disabling and re-enabling triggers
export const truncateAuditTables = async () => {
  // Query the database to find all audit tables (tables starting with 'ZAL') except for specific
  // ones that should not be truncated
  const tablesToTruncate = await sequelize.query(
    `
    SELECT table_name FROM information_schema.tables
    WHERE
      table_name like 'ZAL%' AND
      table_name not in (:keptAuditTables)
  `,
    { raw: true, replacements: { keptAuditTables: KEPT_AUDIT_TABLES } }
  );

  // Iterate through each table and perform truncation
  for await (const table of tablesToTruncate) {
    // Disable triggers before truncating the table
    await sequelize.query(`ALTER TABLE "${table}" DISABLE TRIGGER all`);
    // Truncate the table and restart its identity sequence
    await sequelize.query(`TRUNCATE TABLE "${table}" RESTART IDENTITY`);
    // Re-enable triggers after truncating the table
    await sequelize.query(`ALTER TABLE "${table}" ENABLE TRIGGER all`);
  }
};

// Function to anonymize file names by replacing them with randomly generated file names while
// preserving their original extensions
export const processFiles = async () =>
  sequelize.query(/* sql */ `
  UPDATE "Files"
  SET "originalFileName" =
    CONCAT(
      SUBSTRING(md5(random()::text), 1, 8), -- Generate a random file name using MD5 hash
      SUBSTRING("originalFileName" FROM '\\..*$') -- Preserve the original file extension
    )
  WHERE "originalFileName" IS NOT NULL;
`);

// Notification text is stored pre-rendered with user and recipient names, so it can't be
// anonymized in place; remove notifications from non-production copies instead
export const deleteNotifications = async () => {
  await NotificationUserState.destroy({ where: {} });
  await Notification.destroy({ where: {}, cascade: true });
};

// Function to process and anonymize sensitive data in Activity Reports by replacing specific
// fields with generated fake data
export const processActivityReports = async (where = '') =>
  sequelize.query(/* sql */ `-- Update additionalNotes field
  UPDATE "ActivityReports"
  SET "additionalNotes" = "processHtml"("additionalNotes")
  WHERE "additionalNotes" IS NOT NULL
  ${where};
  
  -- Update context field
  UPDATE "ActivityReports"
  SET "context" = "processHtml"("context")
  WHERE "context" IS NOT NULL
  ${where};
  
  -- Update imported -> 'additionalNotesForThisActivity'
  UPDATE "ActivityReports"
  SET "imported" = jsonb_set(
    "imported",
    '{additionalNotesForThisActivity}',
    to_jsonb("processHtml"("imported"->>'additionalNotesForThisActivity')),
    true
  )
  WHERE "imported" IS NOT NULL AND "imported"->>'additionalNotesForThisActivity' IS NOT NULL
  ${where};
  
  -- Update imported -> 'cdiGranteeName'
  UPDATE "ActivityReports"
  SET "imported" = jsonb_set(
    "imported",
    '{cdiGranteeName}',
    to_jsonb("processHtml"("imported"->>'cdiGranteeName')),
    true
  )
  WHERE "imported" IS NOT NULL AND "imported"->>'cdiGranteeName' IS NOT NULL
  ${where};
  
  -- Update imported -> 'contextForThisActivity'
  UPDATE "ActivityReports"
  SET "imported" = jsonb_set(
    "imported",
    '{contextForThisActivity}',
    to_jsonb("processHtml"("imported"->>'contextForThisActivity')),
    true
  )
  WHERE "imported" IS NOT NULL AND "imported"->>'contextForThisActivity' IS NOT NULL
  ${where};
  
  -- Update imported -> 'createdBy' using convertEmails()
  UPDATE "ActivityReports"
  SET "imported" = jsonb_set(
    "imported",
    '{createdBy}',
    to_jsonb("convertEmails"("imported"->>'createdBy')),
    true
  )
  WHERE "imported" IS NOT NULL AND "imported"->>'createdBy' IS NOT NULL
  ${where};
  
  -- Update imported -> 'granteeFollowUpTasksObjectives'
  UPDATE "ActivityReports"
  SET "imported" = jsonb_set(
    "imported",
    '{granteeFollowUpTasksObjectives}',
    to_jsonb("processHtml"("imported"->>'granteeFollowUpTasksObjectives')),
    true
  )
  WHERE "imported" IS NOT NULL AND "imported"->>'granteeFollowUpTasksObjectives' IS NOT NULL
  ${where};
  
  -- Update imported -> 'granteeName' using convertRecipientNameAndNumber()
  UPDATE "ActivityReports"
  SET "imported" = jsonb_set(
    "imported",
    '{granteeName}',
    to_jsonb(
      array_to_string(
        array(
          SELECT "convertRecipientNameAndNumber"(unnest(string_to_array("imported"->>'granteeName', E'\n')))
        ),
        E'\n'
      )
    ),
    true
  )
  WHERE "imported" IS NOT NULL 
    AND "imported"->>'granteeName' IS NOT NULL
    ${where};
  
  -- Update imported -> 'manager' using convertEmails()
  UPDATE "ActivityReports"
  SET "imported" = jsonb_set(
    "imported",
    '{manager}',
    to_jsonb("convertEmails"("imported"->>'manager')),
    true
  )
  WHERE "imported" IS NOT NULL AND "imported"->>'manager' IS NOT NULL
  ${where};
  
  -- Update imported -> 'modifiedBy' using convertEmails()
  UPDATE "ActivityReports"
  SET "imported" = jsonb_set(
    "imported",
    '{modifiedBy}',
    to_jsonb("convertEmails"("imported"->>'modifiedBy')),
    true
  )
  WHERE "imported" IS NOT NULL AND "imported"->>'modifiedBy' IS NOT NULL
  ${where};
  
  -- Update imported -> 'otherSpecialists' using convertEmails()
  UPDATE "ActivityReports"
  SET "imported" = jsonb_set(
    "imported",
    '{otherSpecialists}',
    to_jsonb("convertEmails"("imported"->>'otherSpecialists')),
    true
  )
  WHERE "imported" IS NOT NULL AND "imported"->>'otherSpecialists' IS NOT NULL
  ${where};
  
  -- Update imported -> 'specialistFollowUpTasksObjectives'
  UPDATE "ActivityReports"
  SET "imported" = jsonb_set(
    "imported",
    '{specialistFollowUpTasksObjectives}',
    to_jsonb("processHtml"("imported"->>'specialistFollowUpTasksObjectives')),
    true
  )
  WHERE "imported" IS NOT NULL AND "imported"->>'specialistFollowUpTasksObjectives' IS NOT NULL
    ${where};
`);

export const processTraningReports = async (where = '') => {
  // Event
  await sequelize.query(/* sql */ `
    -- 1. Update data -> 'creator' field using convertEmails()
    UPDATE "EventReportPilots"
    SET data = jsonb_set(
        data,
        '{creator}',
        CASE
            WHEN "convertEmails"(data ->> 'creator') IS NOT NULL THEN to_jsonb("convertEmails"(data ->> 'creator'))
            ELSE data -> 'creator'
        END,
        false
    )
    WHERE data ? 'creator'
    ${where};

    -- 2. Update data -> 'owner' -> 'name' field using convertUserName()
    UPDATE "EventReportPilots"
    SET data = jsonb_set(
        data,
        '{owner, name}',
        CASE
            WHEN "convertUserName"(data #>> '{owner, name}', (data #>> '{owner, id}')::int) IS NOT NULL THEN to_jsonb("convertUserName"(data #>> '{owner, name}', (data #>> '{owner, id}')::int))
            ELSE data #> '{owner, name}'
        END,
        false
    )
    WHERE data ? 'owner' AND data->'owner' ? 'name'
    ${where};

    -- 3. Update data -> 'owner' -> 'email' field using convertEmails()
    UPDATE "EventReportPilots"
    SET data = jsonb_set(
        data,
        '{owner, email}',
        CASE
            WHEN "convertEmails"(data #>> '{owner, email}') IS NOT NULL THEN to_jsonb("convertEmails"(data #>> '{owner, email}'))
            ELSE data #> '{owner, email}'
        END,
        false
    )
    WHERE data ? 'owner' AND data->'owner' ? 'email'
    ${where};

    -- 4. Update data -> 'owner' -> 'nameWithNationalCenters' field with a suffix, using convertUserName()
    UPDATE "EventReportPilots"
    SET data = jsonb_set(
        data,
        '{owner, nameWithNationalCenters}',
        CASE
            WHEN "convertUserName"(split_part(data #>> '{owner, nameWithNationalCenters}', ',', 1), (data #>> '{owner, id}')::int) IS NOT NULL THEN
                to_jsonb("convertUserName"(split_part(data #>> '{owner, nameWithNationalCenters}', ',', 1), (data #>> '{owner, id}')::int) || ', ' || split_part(data #>> '{owner, nameWithNationalCenters}', ',', 2))
            ELSE data #> '{owner, nameWithNationalCenters}'
        END,
        false
    )
    WHERE data ? 'owner' AND data->'owner' ? 'nameWithNationalCenters'
    ${where};

    -- 5. Update each element's userName in eventReportPilotNationalCenterUsers array using convertUserName()
    UPDATE "EventReportPilots"
    SET data = jsonb_set(
        data,
        '{eventReportPilotNationalCenterUsers}',
        (
            SELECT jsonb_agg(
                CASE 
                    WHEN "convertUserName"(user_elem ->> 'userName', (user_elem ->> 'userId')::int) IS NOT NULL THEN
                        jsonb_set(user_elem, '{userName}', to_jsonb("convertUserName"(user_elem ->> 'userName', (user_elem ->> 'userId')::int)))
                    ELSE user_elem
                END
            )
            FROM jsonb_array_elements(data->'eventReportPilotNationalCenterUsers') AS user_elem
        ),
        false
    )
    WHERE data ? 'eventReportPilotNationalCenterUsers'
    ${where};
  `);
  // Session
  await sequelize.query(/* sql */ `
    UPDATE "SessionReportPilots"
    SET data = jsonb_set(
        data,
        '{recipients}',
        COALESCE(
            (
                SELECT jsonb_agg(new_recipient)
                FROM (
                    SELECT
                        jsonb_set(
                            recipient,
                            '{label}',
                            to_jsonb(new_label)
                        ) AS new_recipient
                    FROM (
                        SELECT
                            recipient,
                            -- Reconstruct the new label
                            CASE
                                WHEN array_length(reversed_parts, 1) >= 3 THEN
                                    "convertRecipientName"(REVERSE(array_to_string(reversed_parts[3:array_upper(reversed_parts, 1)], ' - ')), "value") || ' - ' ||
                                    "convertGrantNumber"(REVERSE(reversed_parts[2]), "value") || ' - ' ||
                                    REVERSE(reversed_parts[1])
                                WHEN array_length(reversed_parts, 1) = 2 THEN
                                    "convertRecipientName"(REVERSE(reversed_parts[2]), "value") || ' - ' ||
                                    "convertGrantNumber"(REVERSE(reversed_parts[1]), "value")
                                WHEN array_length(reversed_parts, 1) = 1 THEN
                                    "convertRecipientName"(REVERSE(reversed_parts[1]), "value")
                                ELSE
                                    recipient ->> 'label'
                            END AS new_label
                        FROM (
                            SELECT
                                recipient,
                                REVERSE(recipient ->> 'label') AS reversed_label,
                                string_to_array(REVERSE(recipient ->> 'label'), ' - ') AS reversed_parts,
                                (recipient ->> 'value')::int "value"
                            FROM jsonb_array_elements(data->'recipients') AS recipient
                        ) sub1
                    ) sub2
                ) sub3
            ),
            data->'recipients'  -- Fallback to original value if transformation fails
        ),
        false
    )
    WHERE data ? 'recipients'
    ${where};
  `);
};

export const processCitationGrantNumbers = async (where = '') =>
  sequelize.query(/* sql */ `
  UPDATE "ActivityReportObjectiveCitations" aroc
  SET
    "grantNumber" = CASE
      WHEN NULLIF(TRIM(aroc."grantNumber"), '') IS NOT NULL THEN COALESCE(
        (
          SELECT gr."number"
          FROM "Grants" gr
          WHERE gr.id = aroc."grantId"
        ),
        "convertGrantNumber"(aroc."grantNumber", aroc."grantId")
      )
    END
  WHERE NULLIF(TRIM(aroc."grantNumber"), '') IS NOT NULL
  ${where};
`);

/* Main function to orchestrate the entire anonymization process, including creating and dropping
 * database functions, hiding users, recipients, and grants, processing activity reports and files,
 * and truncating audit tables
 */
const processData = async (mockReport, { verify } = {}) =>
  sequelize.transaction(async () => {
    // If a mockReport is provided, extract the activity report ID and relevant data
    let activityReportId = null;
    let where = '';
    let userIds = null;
    let recipientsGrants = null;

    if (mockReport) {
      activityReportId = mockReport.id;
      where = `AND id = ${activityReportId}`;
      userIds = [3000, 3001, 3002, 3003];
      recipientsGrants = mockReport.imported.granteeName;
    }

    // Create the necessary database functions for data processing
    await processHtmlCreate();
    await convertEmailsCreate();
    await convertRecipientNameAndNumberCreate();
    await convertGrantNumberCreate();
    await convertRecipientNameCreate();
    await convertUserNameCreate();

    // Anonymize user data
    await hideUsers(userIds);

    // Anonymize recipient and grant data
    await hideRecipientsGrants(recipientsGrants);

    // Anonymize recipient program staff names and emails
    await hideProgramPersonnel();

    // Anonymize activity reports
    await processActivityReports(where);

    await processTraningReports();

    // Anonymize file names
    await processFiles();

    // Bootstrap HSES users and assign permissions
    await bootstrapUsers();

    // Anonymize email log recipients, subjects and send results. After bootstrapUsers, so the logs
    // use each user's final email and name
    await hideMailerLogs();

    // Anonymize communication log notes and staff names, also after bootstrapUsers
    await processCommunicationLogs();

    await processCitationGrantNumbers();

    // Delete all records from the RequestErrors table
    await RequestErrors.destroy({
      where: {},
      truncate: true,
    });

    // Delete all notifications, which contain real user and recipient names
    await deleteNotifications();

    // Drop the database functions used for data processing
    await processHtmlDrop();
    await convertEmailsDrop();
    await convertRecipientNameAndNumberDrop();
    await convertGrantNumberDrop();
    await convertRecipientNameDrop();
    await convertUserNameDrop();

    // Truncate audit tables
    await truncateAuditTables();

    // Verify before committing, so a failed check rolls back to the raw data and a retry starts
    // over from it instead of reprocessing data that was already anonymized
    if (verify) {
      await verify();
    }
  });

// Export the main processData function as the default export of the module
export default processData;
