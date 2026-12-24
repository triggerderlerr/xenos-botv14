function isValid(snowflake) {
    const snowflakeRegex = /^[0-9]{17,19}$/;
    return snowflakeRegex.test(snowflake);
}

module.exports = { isValid };