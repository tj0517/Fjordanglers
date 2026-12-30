/**
 * The address that opens Messages with the number and the text filled in (FA-A.46). iPhone and Mac take the
 * text after "&", Android after "?" (RFC 5724). Every character of the text is escaped, line breaks too.
 */
export const smsAddress = (number: string, text: string, android: boolean) =>
  `sms:${number}${android ? '?' : '&'}body=${encodeURIComponent(text.replace(/\r\n?/g, '\n'))}`
